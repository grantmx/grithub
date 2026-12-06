import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import {
  contentApprovals,
  contentItems,
  practicalBriefs,
  questionVersions,
  questions,
  reviewFlags,
} from "db";
import type { AccessContext, Requirement } from "@/lib/access";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import { queueSectionAudio } from "./sectionAudio";
import type { ServerCtx } from "./context";

/**
 * Content approval workflow (docs/lms/decisions.md ADR-019). A question
 * version, a section's content item version or a practical brief reaches
 * learners only after an assessor approves it and then a different moderator
 * approves it. Database triggers (migration 0026) enforce the order, the roles,
 * append-only records and that approved versions are never edited; this module
 * gives the same rules friendly errors and does the follow-on step when a
 * moderator approves (activate the question version or publish the text).
 *
 * Screens: /staff/content-review (lib/server/contentReview.ts, design.md §14, 2026-12-03).
 */

export type ApprovalTargetType = "question_version" | "content_item" | "practical_brief";
export type ApprovalStage = "assessor" | "moderator";
export type ApprovalOutcome = "approved" | "changes_requested";

export class ApprovalError extends Error {
  constructor(
    public readonly code: "not_found" | "order" | "same_person" | "already" | "flags",
    message: string,
  ) {
    super(message);
    this.name = "ApprovalError";
  }
}

/**
 * Super admins (course publishing only, design.md §14, 2026-12-05) may give
 * either stage, and both stages of the same version (migration 0029).
 */
const STAGE_ROLE: Record<ApprovalStage, Requirement> = {
  assessor: { kind: "roles", anyOf: ["assessor", "super_admin"], stepUp: true },
  moderator: { kind: "roles", anyOf: ["moderator", "super_admin"], stepUp: true },
};
/** Who may see review flags and approval state (never learners or facilitators). */
const REVIEWERS: Requirement = { kind: "roles", anyOf: ["assessor", "moderator", "sdp_admin", "super_admin"], stepUp: true };

type Ctx = ServerCtx;
type DbCtx = Pick<ServerCtx, "db">;

/** The version an approval refers to: question version number, content item version, or 1 for briefs. */
async function targetVersion(ctx: DbCtx, type: ApprovalTargetType, id: string): Promise<number | null> {
  if (type === "question_version") {
    const [v] = await ctx.db.select({ n: questionVersions.versionNo }).from(questionVersions).where(eq(questionVersions.id, id));
    return v?.n ?? null;
  }
  if (type === "content_item") {
    const [c] = await ctx.db.select({ n: contentItems.version }).from(contentItems).where(eq(contentItems.id, id));
    return c?.n ?? null;
  }
  const [b] = await ctx.db.select({ id: practicalBriefs.id }).from(practicalBriefs).where(eq(practicalBriefs.id, id));
  return b ? 1 : null;
}

export type ReviewState = {
  assessor: { outcome: ApprovalOutcome; reviewerId: string | null } | null;
  moderator: { outcome: ApprovalOutcome; reviewerId: string | null } | null;
  approved: boolean;
};

/** Latest outcome per stage for one target version (an approval is final for its stage). */
export async function reviewState(ctx: DbCtx, type: ApprovalTargetType, id: string, version: number): Promise<ReviewState> {
  const rows = await ctx.db
    .select({ stage: contentApprovals.stage, outcome: contentApprovals.outcome, reviewerId: contentApprovals.reviewerId })
    .from(contentApprovals)
    .where(and(eq(contentApprovals.targetType, type), eq(contentApprovals.targetId, id), eq(contentApprovals.targetVersion, version)))
    .orderBy(asc(contentApprovals.createdAt));
  const pick = (stage: ApprovalStage) => {
    const mine = rows.filter((r) => r.stage === stage);
    const approved = mine.find((r) => r.outcome === "approved");
    const last = approved ?? mine[mine.length - 1];
    return last ? { outcome: last.outcome, reviewerId: last.reviewerId } : null;
  };
  const assessor = pick("assessor");
  const moderator = pick("moderator");
  return { assessor, moderator, approved: moderator?.outcome === "approved" };
}

/** True when an assessor and then a moderator approved this version. */
export async function isApproved(ctx: DbCtx, type: ApprovalTargetType, id: string, version: number): Promise<boolean> {
  return (await reviewState(ctx, type, id, version)).approved;
}

/** The item review flags hang off: the question, the section, or the brief itself. */
export async function flagOwner(
  ctx: DbCtx,
  type: ApprovalTargetType,
  id: string,
): Promise<{ type: "question" | "section" | "practical_brief"; id: string } | null> {
  if (type === "question_version") {
    const [v] = await ctx.db.select({ q: questionVersions.questionId }).from(questionVersions).where(eq(questionVersions.id, id));
    return v ? { type: "question", id: v.q } : null;
  }
  if (type === "content_item") {
    const [c] = await ctx.db.select({ s: contentItems.sectionId }).from(contentItems).where(eq(contentItems.id, id));
    return c ? { type: "section", id: c.s } : null;
  }
  return { type: "practical_brief", id };
}

export type ReviewInput = { type: ApprovalTargetType; targetId: string; stage: ApprovalStage; outcome: ApprovalOutcome; note?: string };

/**
 * Check one review against the workflow rules; returns the version it applies to.
 * `superAdmin` (or a short-course sign-off, ADR-022) lets one person give both stages.
 */
/** True when the item belongs to a non-accredited short course (approved as a whole, ADR-022). */
async function inShortCourse(ctx: DbCtx, type: ApprovalTargetType, id: string): Promise<boolean> {
  const [row] = await ctx.db.execute<{ short: boolean }>(sql`select lms_approval_target_is_short_course(${type}::approval_target, ${id}::uuid) as short`);
  return row?.short === true;
}

/** Per-item reviews are for accredited content; short courses use "Approve whole course". */
async function refuseShortCourse(ctx: DbCtx, items: { type: ApprovalTargetType; targetId: string }[]): Promise<void> {
  for (const i of items) {
    if (await inShortCourse(ctx, i.type, i.targetId)) {
      throw new ApprovalError("order", "This is part of a short course: an SDP admin approves the whole course in Content review.");
    }
  }
}

export async function checkReview(ctx: Ctx, userId: string, input: ReviewInput, superAdmin = false): Promise<number> {
  const version = await targetVersion(ctx, input.type, input.targetId);
  if (version === null) throw new ApprovalError("not_found", "That item no longer exists.");
  const state = await reviewState(ctx, input.type, input.targetId, version);
  const mine = input.stage === "assessor" ? state.assessor : state.moderator;
  if (mine?.outcome === "approved") throw new ApprovalError("already", "This version is already approved at this stage.");
  if (input.stage === "moderator" && input.outcome === "approved") {
    if (state.assessor?.outcome !== "approved") throw new ApprovalError("order", "An assessor must approve this version first.");
    if (state.assessor.reviewerId === userId && !superAdmin) {
      throw new ApprovalError("same_person", "You approved this as the assessor; a different moderator must approve it.");
    }
  }
  if (input.outcome === "approved") {
    // Every reviewer note on the item must be ticked Checked first (design.md §14, 2026-12-03).
    const owner = await flagOwner(ctx, input.type, input.targetId);
    if (owner) {
      const [open] = await ctx.db
        .select({ id: reviewFlags.id })
        .from(reviewFlags)
        .where(and(eq(reviewFlags.targetType, owner.type), eq(reviewFlags.targetId, owner.id), eq(reviewFlags.status, "open")))
        .limit(1);
      if (open) throw new ApprovalError("flags", "Tick every reviewer note as checked before approving.");
    }
  }
  return version;
}

/**
 * Record an assessor or moderator review. A moderator approval of a question
 * version makes it the version served (the question becomes active); of a
 * content item, it publishes that text and unpublishes the version it replaces.
 */
export async function recordReview(ctx: Ctx, actor: AccessContext | null, input: ReviewInput): Promise<{ approved: boolean }> {
  const a = await authorize(ctx, actor, STAGE_ROLE[input.stage], `content.review.${input.stage}`);
  const superAdmin = a.roles.has("super_admin");
  await refuseShortCourse(ctx, [input]);
  const version = await checkReview(ctx, a.userId, input, superAdmin);
  return applyReview(ctx, a.userId, input, version, superAdmin);
}

/**
 * Approve every item shown on one review page (design.md §14, 2026-12-03:
 * "Approve all"). All items are checked first, so nothing is recorded when any
 * one of them can't be approved; each approval is still its own record.
 */
export async function approveAll(
  ctx: Ctx,
  actor: AccessContext | null,
  stage: ApprovalStage,
  items: { type: ApprovalTargetType; targetId: string }[],
): Promise<{ approved: number }> {
  const a = await authorize(ctx, actor, STAGE_ROLE[stage], `content.review.${stage}`);
  const superAdmin = a.roles.has("super_admin");
  await refuseShortCourse(ctx, items);
  const inputs: ReviewInput[] = items.map((i) => ({ ...i, stage, outcome: "approved" }));
  const versions: number[] = [];
  for (const input of inputs) versions.push(await checkReview(ctx, a.userId, input, superAdmin));
  for (const [i, input] of inputs.entries()) await applyReview(ctx, a.userId, input, versions[i]!, superAdmin);
  return { approved: inputs.length };
}

/** "Approve as assessor and moderator" (design.md §14, 2026-12-05): super admins only. */
const SUPER_ADMIN: Requirement = { kind: "roles", anyOf: ["super_admin"], stepUp: true };

/**
 * A super admin approves items at both stages in one step. Each item still gets
 * its own assessor record, then its own moderator record (both audited with
 * asSuperAdmin). Every item is checked first, so nothing is recorded when any
 * one of them can't be approved.
 */
export async function approveBothStages(
  ctx: Ctx,
  actor: AccessContext | null,
  items: { type: ApprovalTargetType; targetId: string }[],
): Promise<{ approved: number }> {
  const a = await authorize(ctx, actor, SUPER_ADMIN, "content.review.both");
  await refuseShortCourse(ctx, items);
  const assessor: ReviewInput[] = items.map((i) => ({ ...i, stage: "assessor", outcome: "approved" }));
  const versions: number[] = [];
  for (const input of assessor) versions.push(await checkReview(ctx, a.userId, input, true));
  for (const [i, input] of assessor.entries()) {
    await applyReview(ctx, a.userId, input, versions[i]!, true);
    const moderator: ReviewInput = { ...input, stage: "moderator" };
    await applyReview(ctx, a.userId, moderator, await checkReview(ctx, a.userId, moderator, true), true);
  }
  return { approved: items.length };
}

export async function applyReview(
  ctx: Ctx,
  userId: string,
  input: ReviewInput,
  version: number,
  superAdmin: boolean,
): Promise<{ approved: boolean }> {
  const a = { userId };
  const note = input.note?.trim().slice(0, 2000) || null;

  await ctx.db.transaction(async (tx) => {
    await tx.insert(contentApprovals).values({
      targetType: input.type,
      targetId: input.targetId,
      targetVersion: version,
      stage: input.stage,
      outcome: input.outcome,
      reviewerId: a.userId,
      note,
    });
    if (input.stage !== "moderator" || input.outcome !== "approved") return;
    if (input.type === "question_version") {
      const [v] = await tx.select({ questionId: questionVersions.questionId }).from(questionVersions).where(eq(questionVersions.id, input.targetId));
      // As before ADR-019, a new version brings a retired question back into use.
      await tx
        .update(questions)
        .set({ currentVersionId: input.targetId, status: "active" })
        .where(eq(questions.id, v!.questionId));
    } else if (input.type === "content_item") {
      const [item] = await tx.select().from(contentItems).where(eq(contentItems.id, input.targetId));
      // The text this version replaces (same section, kind and position) stops being shown.
      await tx
        .update(contentItems)
        .set({ status: "draft" })
        .where(
          and(
            eq(contentItems.sectionId, item!.sectionId),
            eq(contentItems.kind, item!.kind),
            eq(contentItems.sortOrder, item!.sortOrder),
            eq(contentItems.status, "published"),
            ne(contentItems.id, item!.id),
          ),
        );
      await tx.update(contentItems).set({ status: "published" }).where(eq(contentItems.id, item!.id));
    }
    // Practical briefs are published by the SDP admin once approved (briefAuthoring.publishBrief).
  });

  await writeAudit(ctx, {
    action: "content.review.recorded",
    actorId: a.userId,
    entityType: input.type,
    entityId: input.targetId,
    // asSuperAdmin: recorded so a two-stage sign-off by one person is visible.
    after: { version, stage: input.stage, outcome: input.outcome, ...(superAdmin ? { asSuperAdmin: true } : {}) },
  });
  const approved = input.stage === "moderator" && input.outcome === "approved";
  if (approved && input.type === "content_item") {
    // Published section text: queue its narration (generated by cron / CLI, sectionAudio.ts).
    const [item] = await ctx.db
      .select({ sectionId: contentItems.sectionId, kind: contentItems.kind })
      .from(contentItems)
      .where(eq(contentItems.id, input.targetId));
    if (item?.kind === "text") {
      await queueSectionAudio(ctx, item.sectionId).catch((e: unknown) => {
        console.error(`[section-audio] queue failed for section ${item.sectionId}: ${(e as Error).message}`);
      });
    }
  }
  return { approved };
}

export type ReviewFlagView = {
  id: string;
  source: "inline_comment" | "added_log";
  sourceRef: string | null;
  note: string;
  status: "open" | "resolved";
};

/** Review flags on one item, for assessors, moderators and SDP admins only. */
export async function reviewFlagsFor(
  ctx: Ctx,
  actor: AccessContext | null,
  target: { type: "qualification" | "module" | "section" | "question" | "practical_brief"; id: string },
): Promise<ReviewFlagView[]> {
  await authorize(ctx, actor, REVIEWERS, "content.flags.view");
  return ctx.db
    .select({ id: reviewFlags.id, source: reviewFlags.source, sourceRef: reviewFlags.sourceRef, note: reviewFlags.note, status: reviewFlags.status })
    .from(reviewFlags)
    .where(and(eq(reviewFlags.targetType, target.type), eq(reviewFlags.targetId, target.id)))
    .orderBy(asc(reviewFlags.createdAt));
}

/** An assessor or moderator marks a flag as checked. */
export async function resolveReviewFlag(ctx: Ctx, actor: AccessContext | null, flagId: string): Promise<void> {
  const a = await authorize(ctx, actor, { kind: "roles", anyOf: ["assessor", "moderator", "super_admin"], stepUp: true }, "content.flags.resolve");
  const done = await ctx.db
    .update(reviewFlags)
    .set({ status: "resolved", resolvedBy: a.userId, resolvedAt: ctx.now() })
    .where(and(eq(reviewFlags.id, flagId), eq(reviewFlags.status, "open")))
    .returning({ id: reviewFlags.id });
  if (done.length === 0) return;
  await writeAudit(ctx, { action: "content.flag.resolved", actorId: a.userId, entityType: "review_flag", entityId: flagId });
}

export type PendingReview = { type: ApprovalTargetType; id: string; version: number; waitingFor: ApprovalStage };

/**
 * What is waiting for review: draft content item versions, question versions
 * newer than the served one (or of draft questions) and draft briefs that are
 * not yet approved by a moderator.
 */
export async function pendingReviews(ctx: Ctx, actor: AccessContext | null, limit = 500): Promise<PendingReview[]> {
  await authorize(ctx, actor, REVIEWERS, "content.review.queue");
  const approvedAt = (type: ApprovalTargetType, stage: ApprovalStage) =>
    ctx.db
      .select({ id: contentApprovals.targetId, version: contentApprovals.targetVersion })
      .from(contentApprovals)
      .where(and(eq(contentApprovals.targetType, type), eq(contentApprovals.stage, stage), eq(contentApprovals.outcome, "approved")));
  const out: PendingReview[] = [];
  const classify = async (type: ApprovalTargetType, items: { id: string; version: number }[]) => {
    if (items.length === 0) return;
    const key = (r: { id: string; version: number }) => `${r.id}:${r.version}`;
    const a = new Set((await approvedAt(type, "assessor")).map(key));
    const m = new Set((await approvedAt(type, "moderator")).map(key));
    for (const i of items) {
      if (m.has(key(i))) continue;
      out.push({ type, id: i.id, version: i.version, waitingFor: a.has(key(i)) ? "moderator" : "assessor" });
    }
  };
  // Question versions: of draft questions (current version), or newer than the served version.
  const versions = await ctx.db
    .select({ id: questionVersions.id, version: questionVersions.versionNo })
    .from(questionVersions)
    .innerJoin(questions, eq(questions.id, questionVersions.questionId))
    .where(
      sql`${questions.status} <> 'retired' AND (
        (${questions.status} = 'draft' AND ${questionVersions.id} = ${questions.currentVersionId})
        OR ${questionVersions.versionNo} > coalesce((SELECT cv.version_no FROM question_versions cv WHERE cv.id = ${questions.currentVersionId}), 0)
      )`,
    )
    .limit(limit);
  await classify("question_version", versions);
  const drafts = await ctx.db
    .select({ id: contentItems.id, version: contentItems.version })
    .from(contentItems)
    .where(eq(contentItems.status, "draft"))
    .limit(limit);
  await classify("content_item", drafts);
  const briefs = await ctx.db
    .select({ id: practicalBriefs.id })
    .from(practicalBriefs)
    .where(inArray(practicalBriefs.status, ["draft"]))
    .limit(limit);
  await classify("practical_brief", briefs.map((b) => ({ id: b.id, version: 1 })));
  return out;
}
