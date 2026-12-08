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
import { ReviewError, saveSectionText } from "@/lib/server/contentReview";
import { approveShortCourse } from "@/lib/server/shortCourseApproval";
import { InputError, checkId, id, text, texts } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";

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

function withParam(path: string, key: string, value: string) {
  const [base, hash] = path.split("#");
  const sep = base!.includes("?") ? "&" : "?";
  return `${base}${sep}${key}=${encodeURIComponent(value)}${hash ? `#${hash}` : ""}`;
}

async function run(
  back: string,
  fn: (ctx: Awaited<ReturnType<typeof getServerCtx>>, actor: Awaited<ReturnType<typeof getActor>>) => Promise<string | void>,
  opts: { stay?: boolean } = {},
) {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  const to = safeNext(back, "/staff/content-review");
  let done: string | void;
  try {
    done = await fn(ctx, actor);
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
    if (e instanceof ApprovalError || e instanceof ReviewError || e instanceof InputError) redirect(withParam(to, "error", e.message));
    throw e;
  }
  // The page we go back to has changed. Without this, a redirect to the URL
  // already open (e.g. "Checked" on a note, which adds no ?done=) only
  // scrolls to the anchor and shows the old page until a second click.
  revalidatePath(to.split(/[?#]/)[0]!);
  // Small in-place changes (ticking a note) refresh the page where it is:
  // no redirect, so the reviewer keeps their scroll position.
  if (opts.stay) return;
  redirect(typeof done === "string" ? withParam(to, "done", done) : to);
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
    return `approved_all:${approved}`;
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
    return `approved_both:${approved}`;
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
