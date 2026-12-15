import { and, asc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { cohorts, enrolments, qualifications, roleGrants, users } from "db";
import type { AccessContext, Requirement, StaffRole } from "@/lib/access";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { reportableCohortIds } from "./reports";
import { visibleEnrolmentIds } from "./staffScope";

/**
 * Staff → Learners (design.md §14, 2026-12-08): the learners a staff member
 * works with, i.e. everyone enrolled in a cohort they facilitate, assess or
 * moderate. A grant without a cohort ("All cohorts") covers every cohort, and
 * so does SDP admin. Other staff are not listed here (that's Admin → People).
 * Names only, no email addresses: staff reach learners through Messages.
 */

export const STAFF_LEARNERS: Requirement = {
  kind: "roles",
  anyOf: ["facilitator", "assessor", "moderator", "sdp_admin"],
  stepUp: false,
};

const COHORT_ROLES = ["facilitator", "assessor", "moderator"] as const satisfies readonly StaffRole[];
type CohortRole = (typeof COHORT_ROLES)[number];

export type MyLearnerCohort = {
  id: string;
  name: string;
  qualificationTitle: string;
  /** The viewer's roles in this cohort (empty when they see it as SDP admin). */
  myRoles: CohortRole[];
  /** The viewer may open the learner progress report for this cohort. */
  canReport: boolean;
  learners: { enrolmentId: string; name: string; status: "active" | "completed" | "withdrawn" }[];
};

export async function listMyLearners(
  ctx: ServerCtx,
  actor: AccessContext | null,
): Promise<MyLearnerCohort[]> {
  const a = await authorize(ctx, actor, STAFF_LEARNERS, "staff.myLearners");
  const grants = await ctx.db
    .select({ role: roleGrants.role, cohortId: roleGrants.cohortId })
    .from(roleGrants)
    .where(
      and(
        eq(roleGrants.userId, a.userId),
        inArray(roleGrants.role, [...COHORT_ROLES]),
        or(isNull(roleGrants.expiresAt), gt(roleGrants.expiresAt, ctx.now())),
      ),
    );
  const allCohorts = a.roles.has("sdp_admin") || grants.some((g) => g.cohortId === null);
  const cohortIds = [...new Set(grants.map((g) => g.cohortId).filter((c): c is string => Boolean(c)))];
  if (!allCohorts && cohortIds.length === 0) return [];

  const rows = await ctx.db
    .select({
      cohortId: cohorts.id,
      cohortName: cohorts.name,
      qualificationTitle: qualifications.title,
      enrolmentId: enrolments.id,
      name: users.displayName,
      status: enrolments.status,
    })
    .from(enrolments)
    .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
    .innerJoin(qualifications, eq(qualifications.id, cohorts.qualificationId))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .where(allCohorts ? undefined : inArray(enrolments.cohortId, cohortIds))
    .orderBy(asc(cohorts.startsOn), asc(cohorts.name), asc(users.displayName));

  const reportable = await reportableCohortIds(ctx, a);
  const visible = await visibleEnrolmentIds(ctx, a, rows.map((r) => r.enrolmentId));
  const rolesFor = (cohortId: string): CohortRole[] =>
    COHORT_ROLES.filter((r) =>
      grants.some((g) => g.role === r && (g.cohortId === null || g.cohortId === cohortId)),
    );

  const byCohort = new Map<string, MyLearnerCohort>();
  for (const r of rows) {
    if (!visible.has(r.enrolmentId)) continue;
    let c = byCohort.get(r.cohortId);
    if (!c) {
      c = {
        id: r.cohortId,
        name: r.cohortName,
        qualificationTitle: r.qualificationTitle,
        myRoles: rolesFor(r.cohortId),
        canReport: reportable === "all" || reportable.includes(r.cohortId),
        learners: [],
      };
      byCohort.set(r.cohortId, c);
    }
    c.learners.push({ enrolmentId: r.enrolmentId, name: r.name, status: r.status });
  }
  return [...byCohort.values()];
}
