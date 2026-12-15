import { and, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { cohorts, enrolments, roleGrants } from "db";
import type { AccessContext, StaffRole } from "@/lib/access";
import { writeAudit } from "./audit";
import { AccessDeniedError } from "./auth";
import type { ServerCtx } from "./context";

/**
 * Cohorts a staff member may act on for a role: cohort-scoped grants
 * (assessor, moderator, facilitator). A grant without a cohort, or a global
 * role (SDP admin, external evaluator), covers every cohort.
 */
export async function cohortScope(
  ctx: Pick<ServerCtx, "db" | "now">,
  actor: AccessContext,
  roles: readonly StaffRole[],
): Promise<string[] | "all"> {
  const rows = await ctx.db
    .select({ role: roleGrants.role, cohortId: roleGrants.cohortId })
    .from(roleGrants)
    .where(
      and(
        eq(roleGrants.userId, actor.userId),
        or(isNull(roleGrants.expiresAt), gt(roleGrants.expiresAt, ctx.now())),
      ),
    );
  const relevant = rows.filter((r) => roles.includes(r.role));
  if (relevant.some((r) => r.cohortId === null)) return "all";
  return [...new Set(relevant.map((r) => r.cohortId!))];
}

export function inScope(scope: string[] | "all", cohortId: string): boolean {
  return scope === "all" || scope.includes(cohortId);
}

/** Throw (and audit) unless the cohort is within the actor's scope for these roles. */
export async function assertCohortScope(
  ctx: Pick<ServerCtx, "db" | "now" | "ipHash">,
  actor: AccessContext,
  roles: readonly StaffRole[],
  cohortId: string,
  target: string,
): Promise<void> {
  if (inScope(await cohortScope(ctx, actor, roles), cohortId)) return;
  await writeAudit(ctx, {
    action: "auth.permission_denied",
    actorId: actor.userId,
    entityType: "cohort",
    entityId: cohortId,
    after: { target, result: "forbidden", reason: "cohort_not_assigned" },
  });
  throw new AccessDeniedError({ result: "forbidden", reason: "missing_role" });
}

/**
 * Monthly groups (ADR-025, design.md §14 2026-12-15): each learner in a
 * rolling group has one facilitator (20 at most). A staff member who is only
 * a facilitator in that group sees only their own learners; SDP admins and
 * anyone who is also the group's assessor or moderator see everyone.
 * Returns the subset of `enrolmentIds` the actor may see in learner lists.
 */
export async function visibleEnrolmentIds(
  ctx: Pick<ServerCtx, "db" | "now">,
  actor: AccessContext,
  enrolmentIds: string[],
): Promise<Set<string>> {
  if (actor.roles.has("sdp_admin") || enrolmentIds.length === 0) return new Set(enrolmentIds);
  const rows = await ctx.db
    .select({ id: enrolments.id, cohortId: enrolments.cohortId, facilitatorId: enrolments.facilitatorId, rolling: cohorts.rolling })
    .from(enrolments)
    .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
    .where(inArray(enrolments.id, enrolmentIds));
  if (!rows.some((r) => r.rolling)) return new Set(enrolmentIds);
  const seesAll = await cohortScope(ctx, actor, ["assessor", "moderator"]);
  return new Set(
    rows
      .filter((r) => !r.rolling || r.facilitatorId === null || r.facilitatorId === actor.userId || inScope(seesAll, r.cohortId))
      .map((r) => r.id),
  );
}
