"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/access";
import { AccessDeniedError } from "@/lib/server/auth";
import {
  ApprovalError,
  type ApprovalOutcome,
  type ApprovalStage,
  type ApprovalTargetType,
  approveAll,
  approveBothStages,
  recordReview,
  resolveReviewFlag,
} from "@/lib/server/contentApproval";
import { ReviewError, nextToReview, saveSectionText } from "@/lib/server/contentReview";
import { approveShortCourse } from "@/lib/server/shortCourseApproval";
import { saveBriefWording } from "@/lib/server/briefAuthoring";
import { InputError, MAX_ITEMS, checkId, id, ids, text, texts } from "@/lib/server/input";
import { PracticalError } from "@/lib/server/practical";
import { getActor, getServerCtx } from "@/lib/server/request";
import { returnUrl, withParam } from "@/lib/returnUrl";

/**
 * Content review actions (design.md §14, 2026-12-03). Every write goes through
 * `authorize` in lib/server/contentApproval.ts / contentReview.ts. Plain form
 * posts that redirect back with a status.
 */

const TYPES: readonly ApprovalTargetType[] = ["question_version", "content_item", "practical_brief"];
const STAGES: readonly ApprovalStage[] = ["assessor", "moderator"];
const OUTCOMES: readonly ApprovalOutcome[] = ["approved", "changes_requested"];

function oneOf<T extends string>(value: string, allowed: readonly T[]): T {
  if (!(allowed as readonly string[]).includes(value)) throw new InputError();
  return value as T;
}

async function run(
  back: string,
  fn: (
    ctx: Awaited<ReturnType<typeof getServerCtx>>,
    actor: Awaited<ReturnType<typeof getActor>>,
  ) => Promise<string | { done: string; to: string } | void>,
  opts: { stay?: boolean } = {},
) {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  let to = safeNext(back, "/staff/content-review");
  let done: string | void;
  try {
    const r = await fn(ctx, actor);
    // Approve all can send the reviewer on to the next page (design.md §14, 2026-12-09).
    if (r && typeof r === "object") {
      revalidatePath(to.split(/[?#]/)[0]!);
      to = safeNext(r.to, "/staff/content-review");
      done = r.done;
    } else done = r;
  } catch (e) {
    if (e instanceof AccessDeniedError) {
      redirect(
        e.decision.result === "stepup"
          ? `/account/passkeys?required=1&next=${encodeURIComponent(to)}`
          : e.decision.result === "signin"
            ? "/signin"
            : "/forbidden",
      );
    }
    if (e instanceof ApprovalError || e instanceof ReviewError || e instanceof InputError) redirect(returnUrl(to, "error", e.message));
    throw e;
  }
  // The page we go back to has changed. Without this, a redirect to the URL
  // already open (e.g. "Checked" on a note, which adds no ?done=) only
  // scrolls to the anchor and shows the old page until a second click.
  revalidatePath(to.split(/[?#]/)[0]!);
  // Small in-place changes (ticking a note) refresh the page where it is:
  // no redirect, so the reviewer keeps their scroll position.
  if (opts.stay) return;
  // Always a URL that differs from the open page (lib/returnUrl.ts), so the
  // page reloads even when Next falls back to a plain browser redirect.
  redirect(returnUrl(to, "done", typeof done === "string" ? done : "saved"));
}

/**
 * After "Approve all": the next lesson, topic or brief waiting for this stage
 * (same module first, then the next modules), or the Content review list when
 * nothing is left (design.md §14, 2026-12-09). `done` gains ":moved:<code>"
 * when the next page is in another module.
 */
async function advanceTo(
  form: FormData,
  ctx: Awaited<ReturnType<typeof getServerCtx>>,
  actor: Awaited<ReturnType<typeof getActor>>,
  stage: ApprovalStage,
  done: string,
): Promise<string | { done: string; to: string }> {
  const current = text(form, "advance", 500);
  if (!current) return done;
  const asModerator = stage === "moderator" ? "?as=moderator" : "";
  const next = await nextToReview(ctx, actor, stage, current);
  if (!next) return { done: `all_done:${done}`, to: `/staff/content-review${asModerator}` };
  return { done: next.module.id === text(form, "moduleId", 100) ? done : `${done}:moved:${text(form, "moduleCode", 100)}`, to: `${next.href}${asModerator}` };
}

/** Approve one item, or send it back with a note. */
export async function reviewAction(form: FormData) {
  await run(text(form, "back"), async (ctx, actor) => {
    const outcome = oneOf(text(form, "outcome"), OUTCOMES);
    const note = text(form, "note", 2000);
    if (outcome === "changes_requested" && !note.trim()) throw new InputError("Say what needs to change.");
    await recordReview(ctx, actor, {
      type: oneOf(text(form, "type"), TYPES),
      targetId: id(form, "targetId"),
      stage: oneOf(text(form, "stage"), STAGES),
      outcome,
      note,
    });
    return outcome === "approved" ? "approved" : "sent_back";
  });
}

/** "Approve all": every item on the page waiting for this reviewer's stage. */
export async function approveAllAction(form: FormData) {
  await run(text(form, "back"), async (ctx, actor) => {
    const stage = oneOf(text(form, "stage"), STAGES);
    const items = texts(form, "item", 500, 100).map((v) => {
      const [type, targetId] = v.split(":");
      return { type: oneOf(type ?? "", TYPES), targetId: checkId(targetId) };
    });
    if (items.length === 0) throw new InputError("Nothing to approve.");
    const { approved } = await approveAll(ctx, actor, stage, items);
    return advanceTo(form, ctx, actor, stage, `approved_all:${approved}`);
  });
}

/** Super admin: approve one item or every listed item at both stages. */
export async function approveBothAction(form: FormData) {
  await run(text(form, "back"), async (ctx, actor) => {
    const items = texts(form, "item", 500, 100).map((v) => {
      const [type, targetId] = v.split(":");
      return { type: oneOf(type ?? "", TYPES), targetId: checkId(targetId) };
    });
    if (items.length === 0) throw new InputError("Nothing to approve.");
    const { approved } = await approveBothStages(ctx, actor, items);
    return advanceTo(form, ctx, actor, "assessor", `approved_both:${approved}`);
  });
}

/** Tick one reviewer note as checked. */
export async function resolveFlagAction(form: FormData) {
  await run(text(form, "back"), async (ctx, actor) => {
    await resolveReviewFlag(ctx, actor, id(form, "flagId"));
  }, { stay: true });
}

export type TextEditState = { error?: string };

/**
 * Save a lesson-text edit as a new version, then return to the review page.
 * Errors come back to the editor (useActionState) so the typed text is kept.
 */
export async function saveTextAction(_prev: TextEditState, form: FormData): Promise<TextEditState> {
  const back = safeNext(text(form, "back"), "/staff/content-review");
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  let saved: { itemId: string; version: number };
  try {
    const itemId = id(form, "itemId");
    saved = await saveSectionText(ctx, actor, itemId, { title: text(form, "title", 300), body: text(form, "body", 200_000) });
  } catch (e) {
    if (e instanceof AccessDeniedError) redirect(e.decision.result === "stepup" ? `/account/passkeys?required=1&next=${encodeURIComponent(back)}` : "/forbidden");
    if (e instanceof ReviewError || e instanceof InputError) return { error: e.message };
    throw e;
  }
  redirect(`${withParam(back.split("#")[0]!, "done", `text_saved:${saved.version}`)}#item-${saved.itemId}`);
}

/** "Approve whole course" for a short course (ADR-022; design.md §14, 2026-12-06). */
export async function approveShortCourseAction(form: FormData) {
  await run(text(form, "back"), async (ctx, actor) => {
    const r = await approveShortCourse(ctx, actor, id(form, "qualificationId"));
    if (r.examProblems.length) throw new ApprovalError("order", `Approved ${r.approved} item(s), but the final exam can't open yet: ${r.examProblems.join(" ")}`);
    return "course_approved";
  });
}

export type BriefWordingState = { error?: string };

/**
 * Save a brief's wording in place (design.md §14, 2026-12-09), then return to
 * the review page. Errors come back to the editor so the typed text is kept.
 */
export async function saveBriefWordingAction(_prev: BriefWordingState, form: FormData): Promise<BriefWordingState> {
  const back = safeNext(text(form, "back"), "/staff/content-review");
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  let briefId: string;
  try {
    briefId = id(form, "briefId");
    const criterionIds = ids(form, "criterionId");
    const criterionLabels = texts(form, "criterionLabel", MAX_ITEMS, 500);
    const criterionGuidance = texts(form, "criterionGuidance", MAX_ITEMS, 5_000);
    const variantIds = ids(form, "variantId");
    const variantText = texts(form, "variantInstructions", MAX_ITEMS, 50_000);
    if (criterionLabels.length !== criterionIds.length || criterionGuidance.length !== criterionIds.length || variantText.length !== variantIds.length) {
      throw new InputError();
    }
    await saveBriefWording(ctx, actor, briefId, {
      title: text(form, "title", 300),
      instructions: text(form, "instructions", 200_000),
      markingGuide: text(form, "markingGuide", 200_000),
      criteria: criterionIds.map((cid, i) => ({ id: cid, label: criterionLabels[i]!, guidance: criterionGuidance[i]! })),
      variants: variantIds.map((vid, i) => ({ id: vid, instructions: variantText[i]! })),
    });
  } catch (e) {
    if (e instanceof AccessDeniedError) redirect(e.decision.result === "stepup" ? `/account/passkeys?required=1&next=${encodeURIComponent(back)}` : "/forbidden");
    if (e instanceof PracticalError || e instanceof InputError) return { error: e.message };
    throw e;
  }
  redirect(`${withParam(back.split("#")[0]!, "done", "brief_saved")}#item-${briefId}`);
}
