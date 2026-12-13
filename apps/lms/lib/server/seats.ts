import { and, eq, inArray } from "drizzle-orm";
import { type Database, cohorts, enrolments, seats } from "db";
import type { Requirement } from "@/lib/access";
import { ORG } from "@/lib/tenant";

/**
 * Pieces shared by orders (lib/server/orders.ts) and claims
 * (lib/server/claims.ts): who may do what, order references, and putting a
 * place holder on a course.
 */

export const LEARNER: Requirement = { kind: "user" };
export const BUYER: Requirement = { kind: "user", allowDuringSetup: true };
export const ORDER_ADMIN: Requirement = { kind: "roles", anyOf: ["sdp_admin"], stepUp: true };

/** "GRIT-1001" */
export const orderReference = (n: number) => `${ORG.orderPrefix}-${n}`;
export const orderPath = (id: string) => `/orders/${id}`;

// A transaction is used exactly like the database for these queries.
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export const asDb = (tx: Tx) => tx as unknown as Database; // same query API; only $client differs

/**
 * The courses among `qualificationIds` this person already has: an active or
 * completed enrolment in any cohort of it, or a paid seat waiting for staff.
 */
export async function ownedCourseIds(db: Database, userId: string, qualificationIds: string[]): Promise<Set<string>> {
  if (qualificationIds.length === 0) return new Set();
  const enrolled = await db
    .select({ id: cohorts.qualificationId })
    .from(enrolments)
    .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
    .where(and(eq(enrolments.userId, userId), inArray(cohorts.qualificationId, qualificationIds), inArray(enrolments.status, ["active", "completed"])));
  const waiting = await db
    .select({ id: seats.qualificationId })
    .from(seats)
    .where(and(eq(seats.userId, userId), inArray(seats.qualificationId, qualificationIds), eq(seats.status, "claimed")));
  return new Set([...enrolled, ...waiting].map((r) => r.id));
}

/**
 * Enrol the seat's holder on the course's open cohort and place the seat.
 * Without an open cohort the seat stays claimed and shows on Paid seats for
 * staff.
 */
export async function enrolOnOpenCohort(db: Database, userId: string, qualificationId: string, seatId: string, now: Date): Promise<string | null> {
  const [cohort] = await db
    .select({ id: cohorts.id })
    .from(cohorts)
    .where(and(eq(cohorts.qualificationId, qualificationId), eq(cohorts.openEnrolment, true)))
    .limit(1);
  if (!cohort) return null;
  const [existing] = await db
    .select({ id: enrolments.id, status: enrolments.status })
    .from(enrolments)
    .where(and(eq(enrolments.userId, userId), eq(enrolments.cohortId, cohort.id)));
  let enrolmentId: string;
  if (existing) {
    enrolmentId = existing.id;
    // Coming back after a refund or withdrawal: the old progress is kept.
    if (existing.status === "withdrawn") await db.update(enrolments).set({ status: "active" }).where(eq(enrolments.id, existing.id));
  } else {
    const [row] = await db.insert(enrolments).values({ userId, cohortId: cohort.id }).returning({ id: enrolments.id });
    enrolmentId = row!.id;
  }
  // The enrolments trigger has usually placed it already; this covers an
  // enrolment that was active before (no status change, so no trigger).
  await db
    .update(seats)
    .set({ status: "placed", enrolmentId, placedAt: now })
    .where(and(eq(seats.id, seatId), eq(seats.status, "claimed")));
  return enrolmentId;
}
