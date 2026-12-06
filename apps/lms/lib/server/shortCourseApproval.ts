import { and, eq, inArray, sql } from "drizzle-orm";
import {
  assessmentBlueprints,
  assessmentSchedules,
  cohorts,
  contentApprovals,
  contentItems,
  modules,
  qualifications,
  questionBanks,
  questionVersions,
  questions,
  reviewFlags,
  sections,
} from "db";
import type { AccessContext, Requirement } from "@/lib/access";
import { validateBlueprint } from "./authoring";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import { type ApprovalTargetType, ApprovalError, applyReview, checkReview } from "./contentApproval";
import type { ServerCtx } from "./context";

/**
 * One sign-off for a non-accredited short course (ADR-022; design.md §14,
 * 2026-12-06: "Approve whole course" in Content review). An SDP admin or a
 * super admin approves every lesson text and question version still waiting,
 * which the database records as the assessor and moderator approvals by the
 * same person (migration 0030 allows that for short courses only). Approving
 * the course also marks its open reviewer notes as checked, and opens the
 * final exam: the blueprint is published and scheduled on the course's open
 * cohort with no closing date in practice. Publishing the course on Learn
 * stays a separate step (Admin → Courses).
 */

export const SHORT_COURSE_APPROVER: Requirement = { kind: "roles", anyOf: ["sdp_admin", "super_admin"], stepUp: true };

/** The final exam stays open for self-paced learners; schedules need a closing time. */
const OPEN_UNTIL = new Date("2100-01-01T00:00:00Z");

type Ctx = ServerCtx;
type Target = { type: ApprovalTargetType; id: string; version: number };

export type ShortCourseReviewState = {
  /** Lesson texts and question versions not yet approved. */
  pending: number;
  /** Open reviewer notes on the course's lessons, questions and modules. */
  openNotes: number;
  /** The final exam is published and scheduled. */
  examOpen: boolean;
};

async function courseModules(ctx: Pick<Ctx, "db">, qualificationId: string): Promise<string[]> {
  const [q] = await ctx.db.select({ kind: qualifications.kind }).from(qualifications).where(eq(qualifications.id, qualificationId));
  if (!q || q.kind !== "short_course") throw new ApprovalError("not_found", "That short course no longer exists.");
  return (await ctx.db.select({ id: modules.id }).from(modules).where(eq(modules.qualificationId, qualificationId))).map((m) => m.id);
}

/** Lesson texts and question versions of the course that no one has fully approved. */
async function pendingTargets(ctx: Pick<Ctx, "db">, moduleIds: string[]): Promise<Target[]> {
  if (moduleIds.length === 0) return [];
  const moderatorApproved = (type: ApprovalTargetType) =>
    sql`exists (select 1 from content_approvals ca where ca.target_type = ${type} and ca.stage = 'moderator' and ca.outcome = 'approved'`;
  const versions = await ctx.db
    .select({ id: questionVersions.id, version: questionVersions.versionNo })
    .from(questionVersions)
    .innerJoin(questions, eq(questions.id, questionVersions.questionId))
    .innerJoin(questionBanks, eq(questionBanks.id, questions.bankId))
    .where(
      and(
        inArray(questionBanks.moduleId, moduleIds),
        sql`${questions.status} <> 'retired'`,
        // The newest version of each question.
        sql`${questionVersions.versionNo} = (select max(v2.version_no) from question_versions v2 where v2.question_id = ${questions.id})`,
        sql`not ${moderatorApproved("question_version")} and ca.target_id = ${questionVersions.id} and ca.target_version = ${questionVersions.versionNo})`,
      ),
    );
  const texts = await ctx.db
    .select({ id: contentItems.id, version: contentItems.version })
    .from(contentItems)
    .innerJoin(sections, eq(sections.id, contentItems.sectionId))
    .where(
      and(
        inArray(sections.moduleId, moduleIds),
        eq(contentItems.status, "draft"),
        sql`not ${moderatorApproved("content_item")} and ca.target_id = ${contentItems.id} and ca.target_version = ${contentItems.version})`,
      ),
    );
  return [
    ...texts.map((t) => ({ type: "content_item" as const, id: t.id, version: t.version })),
    ...versions.map((v) => ({ type: "question_version" as const, id: v.id, version: v.version })),
  ];
}

/** Open reviewer notes on the course's modules, lessons and questions. */
async function openNoteIds(ctx: Pick<Ctx, "db">, moduleIds: string[]): Promise<string[]> {
  if (moduleIds.length === 0) return [];
  const rows = await ctx.db
    .select({ id: reviewFlags.id })
    .from(reviewFlags)
    .where(
      and(
        eq(reviewFlags.status, "open"),
        sql`(
          (${reviewFlags.targetType} = 'module' and ${reviewFlags.targetId} in ${moduleIds})
          or (${reviewFlags.targetType} = 'section' and ${reviewFlags.targetId} in (select s.id from sections s where s.module_id in ${moduleIds}))
          or (${reviewFlags.targetType} = 'question' and ${reviewFlags.targetId} in (
            select q.id from questions q join question_banks b on b.id = q.bank_id where b.module_id in ${moduleIds}))
        )`,
      ),
    );
  return rows.map((r) => r.id);
}

async function finalExam(ctx: Pick<Ctx, "db">, moduleIds: string[]) {
  if (moduleIds.length === 0) return null;
  const [bp] = await ctx.db
    .select()
    .from(assessmentBlueprints)
    .where(and(inArray(assessmentBlueprints.moduleId, moduleIds), sql`${assessmentBlueprints.kind}::text = 'final'`))
    .limit(1);
  return bp ?? null;
}

async function openCohortId(ctx: Pick<Ctx, "db">, qualificationId: string): Promise<string | null> {
  const [c] = await ctx.db
    .select({ id: cohorts.id })
    .from(cohorts)
    .where(and(eq(cohorts.qualificationId, qualificationId), eq(cohorts.openEnrolment, true)));
  return c?.id ?? null;
}

/** What "Approve whole course" would do (shown next to the button). */
export async function shortCourseReviewState(ctx: Ctx, actor: AccessContext | null, qualificationId: string): Promise<ShortCourseReviewState> {
  await authorize(ctx, actor, SHORT_COURSE_APPROVER, "content.review.short_course.view");
  const moduleIds = await courseModules(ctx, qualificationId);
  const [pending, notes, bp, cohortId] = await Promise.all([
    pendingTargets(ctx, moduleIds),
    openNoteIds(ctx, moduleIds),
    finalExam(ctx, moduleIds),
    openCohortId(ctx, qualificationId),
  ]);
  let examOpen = false;
  if (bp?.status === "published" && cohortId) {
    const [s] = await ctx.db
      .select({ id: assessmentSchedules.id })
      .from(assessmentSchedules)
      .where(and(eq(assessmentSchedules.blueprintId, bp.id), eq(assessmentSchedules.cohortId, cohortId)));
    examOpen = Boolean(s);
  }
  return { pending: pending.length, openNotes: notes.length, examOpen };
}

export type ShortCourseApproval = { approved: number; notesChecked: number; examOpened: boolean; examProblems: string[] };

/**
 * Approve everything waiting in a short course, check its notes and open the
 * final exam. Safe to repeat: after a re-import it approves only what changed.
 */
export async function approveShortCourse(ctx: Ctx, actor: AccessContext | null, qualificationId: string): Promise<ShortCourseApproval> {
  const a = await authorize(ctx, actor, SHORT_COURSE_APPROVER, "content.review.short_course");
  const moduleIds = await courseModules(ctx, qualificationId);

  // One sign-off covers the course's reviewer notes.
  const notes = await openNoteIds(ctx, moduleIds);
  if (notes.length) {
    await ctx.db
      .update(reviewFlags)
      .set({ status: "resolved", resolvedBy: a.userId, resolvedAt: ctx.now() })
      .where(and(inArray(reviewFlags.id, notes), eq(reviewFlags.status, "open")));
  }

  const targets = await pendingTargets(ctx, moduleIds);
  for (const t of targets) {
    const [assessorDone] = await ctx.db
      .select({ id: contentApprovals.id })
      .from(contentApprovals)
      .where(
        and(
          eq(contentApprovals.targetType, t.type),
          eq(contentApprovals.targetId, t.id),
          eq(contentApprovals.targetVersion, t.version),
          eq(contentApprovals.stage, "assessor"),
          eq(contentApprovals.outcome, "approved"),
        ),
      )
      .limit(1);
    if (!assessorDone) {
      const input = { type: t.type, targetId: t.id, stage: "assessor" as const, outcome: "approved" as const };
      await applyReview(ctx, a.userId, input, await checkReview(ctx, a.userId, input, true), true);
    }
    const input = { type: t.type, targetId: t.id, stage: "moderator" as const, outcome: "approved" as const };
    await applyReview(ctx, a.userId, input, await checkReview(ctx, a.userId, input, true), true);
  }

  // Open the final exam: publish the blueprint and schedule it on the open cohort.
  let examOpened = false;
  let examProblems: string[] = [];
  const bp = await finalExam(ctx, moduleIds);
  const cohortId = await openCohortId(ctx, qualificationId);
  if (!bp || !cohortId) examProblems = ["The course has no final exam or open cohort: import the package again."];
  else {
    if (bp.status !== "published") {
      const v = await validateBlueprint(ctx, bp.id);
      examProblems = v.errors;
      if (v.errors.length === 0) {
        await ctx.db.update(assessmentBlueprints).set({ status: "published", publishedAt: ctx.now() }).where(eq(assessmentBlueprints.id, bp.id));
      }
    }
    if (examProblems.length === 0) {
      const [s] = await ctx.db
        .select({ id: assessmentSchedules.id })
        .from(assessmentSchedules)
        .where(and(eq(assessmentSchedules.blueprintId, bp.id), eq(assessmentSchedules.cohortId, cohortId)));
      if (!s) {
        await ctx.db.insert(assessmentSchedules).values({ cohortId, blueprintId: bp.id, opensAt: ctx.now(), closesAt: OPEN_UNTIL, createdBy: a.userId });
      }
      examOpened = true;
    }
  }

  await writeAudit(ctx, {
    action: "content.review.short_course_approved",
    actorId: a.userId,
    entityType: "qualification",
    entityId: qualificationId,
    after: { approved: targets.length, notesChecked: notes.length, examOpened, examProblems: examProblems.length },
  });
  return { approved: targets.length, notesChecked: notes.length, examOpened, examProblems };
}
