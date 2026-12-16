"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { safeNext } from "@/lib/access";
import {
  LearningError,
  completeSection,
  getMediaForLearner,
  getNarrationForLearner,
} from "@/lib/server/learning";
import { evidenceStore } from "@/lib/server/evidenceStore";
import {
  playbackGrant,
  readMuxConfig,
  type PlaybackGrant,
} from "@/lib/server/mux";
import { CatalogueError, setInterest } from "@/lib/server/catalogue";
import { savePreferences } from "@/lib/server/preferences";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/server/ratelimit";
import {
  InputError,
  checkId,
  checkText,
  id,
  optionalText,
} from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";
import { retryCheck, submitCheckAnswer } from "@/lib/server/sectionCheck";

/**
 * Learner actions. All are plain form posts, so the learning page works
 * without JavaScript (design.md §11). Most redirect back to the page; the
 * section check and Mark as completed return state instead (see below).
 */

async function requireActor() {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  if (!actor) redirect("/signin");
  return { ctx, actor };
}

async function backTo(fallback: string) {
  const referer = (await headers()).get("referer");
  if (!referer) return fallback;
  try {
    const url = new URL(referer);
    return safeNext(url.pathname + url.search, fallback);
  } catch {
    return fallback;
  }
}

export async function savePreferencesAction(form: FormData): Promise<void> {
  const { ctx, actor } = await requireActor();
  await savePreferences(ctx, actor.userId, {
    textSize: optionalText(form, "textSize", 100),
    theme: optionalText(form, "theme", 100),
  });
  // The preferences render in the shared learner layout. Redirecting back to
  // the same URL alone reuses the client's cached layout, so the theme and
  // text size would not change until a full reload.
  revalidatePath("/", "layout");
  redirect(await backTo("/"));
}

/**
 * Display menu text size, from the header control (JavaScript): the browser
 * has already applied the size, so this only saves it. No redirect.
 */
export async function saveTextSizeAction(textSize: string): Promise<void> {
  const { ctx, actor } = await requireActor();
  await savePreferences(ctx, actor.userId, {
    textSize: checkText(textSize, 4),
  });
  revalidatePath("/", "layout");
}

/** "I'm interested" / "Remove" on a Learn page course card. */
export async function courseInterestAction(form: FormData): Promise<void> {
  const { ctx, actor } = await requireActor();
  const qualificationId = id(form, "qualificationId");
  const interested = optionalText(form, "interested", 1) === "1";
  try {
    await setInterest(ctx, actor, qualificationId, interested);
  } catch (e) {
    if (e instanceof CatalogueError || e instanceof InputError)
      redirect("/learn/courses?interest=error");
    throw e;
  }
  // Back to where the button was (Browse with its filters, or Home's Featured
  // row / Interested tab), at the course.
  redirect(`${await backTo("/learn/courses")}#course-${qualificationId}`);
}

const sectionUrl = (sectionId: string, hash = "") =>
  `/learn/section/${encodeURIComponent(sectionId)}${hash}`;

/**
 * What the section check and Mark as completed forms get back. They run with
 * useActionState, so answering a question updates the page in place: no
 * redirect, no reload, and Fundisa keeps talking (2026-12-15). On success the
 * section page is revalidated, so its fresh state (result, next question,
 * "Section complete") arrives in the same response. Without JavaScript the
 * same forms post and the page renders with the notice.
 */
export type SectionFormState = {
  /** Key of a message to show (CheckCard / CompleteControl NOTICES), or null. */
  notice: "choose" | "required" | "error" | null;
  /** True after this form's last action succeeded. */
  done: boolean;
};

const ok: SectionFormState = { notice: null, done: true };
const fail = (notice: NonNullable<SectionFormState["notice"]>): SectionFormState => ({
  notice,
  done: false,
});

export async function submitCheckAction(
  _prev: SectionFormState,
  form: FormData,
): Promise<SectionFormState> {
  const { ctx, actor } = await requireActor();
  const sectionId = id(form, "sectionId");
  const token = optionalText(form, "token", 200);
  if (!token) return fail("choose");
  try {
    await submitCheckAnswer(ctx, actor, id(form, "attemptId"), token);
  } catch (e) {
    if (e instanceof LearningError || e instanceof InputError)
      return fail("error");
    throw e;
  }
  revalidatePath(sectionUrl(sectionId));
  return ok;
}

export async function retryCheckAction(
  _prev: SectionFormState,
  form: FormData,
): Promise<SectionFormState> {
  const { ctx, actor } = await requireActor();
  const sectionId = id(form, "sectionId");
  try {
    await retryCheck(ctx, actor, sectionId);
  } catch (e) {
    if (e instanceof LearningError || e instanceof InputError)
      return fail("error");
    throw e;
  }
  revalidatePath(sectionUrl(sectionId));
  return ok;
}

export async function completeSectionAction(
  _prev: SectionFormState,
  form: FormData,
): Promise<SectionFormState> {
  const { ctx, actor } = await requireActor();
  const sectionId = id(form, "sectionId");
  try {
    await completeSection(ctx, actor, sectionId);
  } catch (e) {
    if (e instanceof LearningError && e.code === "check_required")
      return fail("required");
    throw e;
  }
  revalidatePath(sectionUrl(sectionId));
  return ok;
}

/** How long a narration link works: long enough to listen, pause and come back. */
const NARRATION_LINK_TTL_MS = 2 * 60 * 60 * 1000;

export type NarrationGrant =
  | { available: true; url: string }
  | { available: false };

/**
 * Called only when the learner presses Listen on a section's narration:
 * checks enrolment, then returns a short-lived signed link to the private MP3.
 */
export async function getNarrationAction(
  narrationId: string,
): Promise<NarrationGrant> {
  const { ctx, actor } = await requireActor();
  await enforceRateLimit(ctx, RATE_LIMITS.mediaPlayback, actor.userId);
  try {
    const { pathname } = await getNarrationForLearner(
      ctx,
      actor,
      checkId(narrationId),
    );
    const store = evidenceStore();
    if (store.kind === "none") return { available: false };
    return {
      available: true,
      url: await store.signedGetUrl(pathname, NARRATION_LINK_TTL_MS),
    };
  } catch (e) {
    if (e instanceof LearningError || e instanceof InputError)
      return { available: false };
    throw e;
  }
}

/**
 * Called only when the learner presses Watch/Listen: returns short-lived
 * signed playback tokens (or { available: false } without Mux config).
 */
export async function getPlaybackAction(
  contentItemId: string,
): Promise<PlaybackGrant> {
  const { ctx, actor } = await requireActor();
  await enforceRateLimit(ctx, RATE_LIMITS.mediaPlayback, actor.userId);
  try {
    const item = await getMediaForLearner(ctx, actor, checkId(contentItemId));
    return playbackGrant(readMuxConfig(), item.playbackId);
  } catch (e) {
    if (e instanceof LearningError || e instanceof InputError)
      return { available: false };
    throw e;
  }
}
