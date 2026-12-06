import { and, eq, isNull } from "drizzle-orm";
import { cohorts, enrolments, qualifications } from "db";
import type { AccessContext, Requirement } from "@/lib/access";
import { courseOffer } from "@/lib/courseOffer";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";

/**
 * Self-enrolment on a free, published short course (ADR-022). The learner
 * joins the course's open cohort. Accredited programmes are never
 * self-enrolled (staff enrol them), and paid short courses wait for the
 * purchase flow (lib/courseOffer.ts decides, so the card and the server agree).
 * Joining a short course makes /setup ask for the certificate details.
 */

const LEARNER: Requirement = { kind: "user" };

export class EnrolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnrolError";
  }
}

export async function enrolInShortCourse(
  ctx: ServerCtx,
  actor: AccessContext | null,
  qualificationId: string,
): Promise<{ enrolmentId: string; created: boolean }> {
  const a = await authorize(ctx, actor, LEARNER, "learner.enrol");
  const [course] = await ctx.db
    .select({ kind: qualifications.kind, status: qualifications.status, priceCents: qualifications.priceCents })
    .from(qualifications)
    .where(and(eq(qualifications.id, qualificationId), isNull(qualifications.archivedAt)));
  if (!course || course.status !== "active") throw new EnrolError("This course isn't open for enrolment.");
  if (courseOffer(course) !== "enrol") throw new EnrolError("You can't enrol on this course yourself.");
  const [cohort] = await ctx.db
    .select({ id: cohorts.id })
    .from(cohorts)
    .where(and(eq(cohorts.qualificationId, qualificationId), eq(cohorts.openEnrolment, true)));
  if (!cohort) throw new EnrolError("This course isn't open for enrolment.");

  const [existing] = await ctx.db
    .select({ id: enrolments.id, status: enrolments.status })
    .from(enrolments)
    .where(and(eq(enrolments.userId, a.userId), eq(enrolments.cohortId, cohort.id)));
  if (existing) {
    // Coming back after withdrawing: the old progress is kept.
    if (existing.status === "withdrawn") {
      await ctx.db.update(enrolments).set({ status: "active" }).where(eq(enrolments.id, existing.id));
      await writeAudit(ctx, { action: "learner.enrolled", actorId: a.userId, entityType: "enrolment", entityId: existing.id, after: { rejoined: true } });
    }
    return { enrolmentId: existing.id, created: false };
  }
  const [row] = await ctx.db
    .insert(enrolments)
    .values({ userId: a.userId, cohortId: cohort.id })
    .onConflictDoNothing()
    .returning({ id: enrolments.id });
  if (!row) {
    const [again] = await ctx.db
      .select({ id: enrolments.id })
      .from(enrolments)
      .where(and(eq(enrolments.userId, a.userId), eq(enrolments.cohortId, cohort.id)));
    return { enrolmentId: again!.id, created: false };
  }
  await writeAudit(ctx, { action: "learner.enrolled", actorId: a.userId, entityType: "enrolment", entityId: row.id, after: { cohortId: cohort.id } });
  return { enrolmentId: row.id, created: true };
}
