import { and, eq, inArray, isNull, ne, or, gt, sql } from "drizzle-orm";
import { cohorts, enrolments, qualifications, roleGrants, users } from "db";
import type { AccessContext, StaffRole } from "@/lib/access";
import { EMAIL_RE } from "@/lib/csv";
import {
  ALL_COHORTS_ROLES,
  GLOBAL_ROLES,
  GRANTABLE_ROLES,
  type GrantableRole,
  ROLE_LABELS,
  isGrantableRole,
} from "@/lib/staffRoles";
import type { ServerCtx } from "./context";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import { invitationEmail, roleAddedEmail, sendEmail } from "./email";
import { ADMIN, OnboardingError, deactivateUser } from "./onboarding";
import { issueToken } from "./tokens";

/**
 * Admin → People → Staff (design.md S8; §14, 2026-12-06): invite the team and
 * manage their role grants. Every function needs an SDP admin with a passkey.
 * Super admin is never granted or removed here (database owner only).
 */

export { GRANTABLE_ROLES, ROLE_LABELS, type GrantableRole } from "@/lib/staffRoles";

export type GrantInput = {
  role: string;
  /** Cohort ids, or "all" (facilitator and moderator only). Ignored for global roles. */
  cohorts: string[] | "all";
  /** External evaluator only: the last day of access (YYYY-MM-DD). */
  expiresOn?: string;
  /** Replace a cohort's current assessor (after the admin confirmed). */
  replaceAssessor?: boolean;
};

export type AssessorClash = { cohortId: string; cohortName: string; currentName: string };

export type GrantResult =
  | { ok: true; userId: string; invited: boolean; replaced: number }
  | { ok: false; needsConfirm: AssessorClash[] };

type Plan = {
  role: GrantableRole;
  cohortIds: (string | null)[];
  expiresAt: Date | null;
  clashes: (AssessorClash & { grantId: string })[];
};

/** Validate a grant and look up assessor clashes. Writes nothing. */
async function planGrant(
  ctx: ServerCtx,
  userId: string | null,
  input: GrantInput,
): Promise<Plan> {
  if (!isGrantableRole(input.role)) throw new OnboardingError("Choose a role.");
  const role = input.role;

  let cohortIds: (string | null)[];
  if (GLOBAL_ROLES.includes(role)) {
    cohortIds = [null];
  } else if (input.cohorts === "all") {
    if (!ALL_COHORTS_ROLES.includes(role))
      throw new OnboardingError("An assessor is assigned to specific cohorts. Choose one or more.");
    cohortIds = [null];
  } else {
    const ids = [...new Set(input.cohorts)];
    if (ids.length === 0) throw new OnboardingError("Choose at least one cohort.");
    const found = await ctx.db
      .select({ id: cohorts.id })
      .from(cohorts)
      .where(inArray(cohorts.id, ids));
    if (found.length !== ids.length) throw new OnboardingError("One of those cohorts no longer exists.");
    cohortIds = ids;
  }

  let expiresAt: Date | null = null;
  if (role === "external_evaluator") {
    if (!input.expiresOn || !/^\d{4}-\d{2}-\d{2}$/.test(input.expiresOn))
      throw new OnboardingError("Choose the last day of the evaluator's access.");
    // Access runs to the end of the chosen day (UTC).
    expiresAt = new Date(`${input.expiresOn}T23:59:59.999Z`);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= ctx.now())
      throw new OnboardingError("The last day of access must be today or later.");
  }

  const named = cohortIds.filter((c): c is string => c !== null);

  // Staff can't hold a role in a cohort they're enrolled in as a learner (roles.md).
  if (userId && named.length > 0) {
    const [enrolled] = await ctx.db
      .select({ name: cohorts.name })
      .from(enrolments)
      .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
      .where(and(eq(enrolments.userId, userId), inArray(enrolments.cohortId, named)))
      .limit(1);
    if (enrolled)
      throw new OnboardingError(
        `They are enrolled as a learner in ${enrolled.name}, so they can't be staff there.`,
      );
  }

  let clashes: Plan["clashes"] = [];
  if (role === "assessor" && named.length > 0) {
    const rows = await ctx.db
      .select({
        grantId: roleGrants.id,
        cohortId: cohorts.id,
        cohortName: cohorts.name,
        currentName: users.displayName,
        userId: roleGrants.userId,
      })
      .from(roleGrants)
      .innerJoin(cohorts, eq(cohorts.id, roleGrants.cohortId))
      .innerJoin(users, eq(users.id, roleGrants.userId))
      .where(and(eq(roleGrants.role, "assessor"), inArray(roleGrants.cohortId, named)));
    clashes = rows
      .filter((r) => r.userId !== userId)
      .map(({ grantId, cohortId, cohortName, currentName }) => ({
        grantId,
        cohortId,
        cohortName,
        currentName,
      }));
  }
  return { role, cohortIds, expiresAt, clashes };
}

/** Insert the plan's grants (replacing clashing assessors). Returns new grant ids. */
async function commitGrant(
  tx: Pick<ServerCtx, "db">["db"],
  adminId: string,
  userId: string,
  plan: Plan,
): Promise<{ added: { id: string; cohortId: string | null }[]; updated: boolean }> {
  if (plan.clashes.length > 0) {
    await tx.delete(roleGrants).where(
      inArray(
        roleGrants.id,
        plan.clashes.map((c) => c.grantId),
      ),
    );
  }
  const added = await tx
    .insert(roleGrants)
    .values(
      plan.cohortIds.map((cohortId) => ({
        userId,
        role: plan.role,
        cohortId,
        expiresAt: plan.expiresAt,
        grantedBy: adminId,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: roleGrants.id, cohortId: roleGrants.cohortId });
  // Re-granting an evaluator moves the end date.
  let updated = false;
  if (added.length === 0 && plan.role === "external_evaluator") {
    const rows = await tx
      .update(roleGrants)
      .set({ expiresAt: plan.expiresAt, grantedBy: adminId })
      .where(and(eq(roleGrants.userId, userId), eq(roleGrants.role, "external_evaluator")))
      .returning({ id: roleGrants.id });
    updated = rows.length > 0;
  }
  return { added, updated };
}

async function auditGrants(
  ctx: ServerCtx,
  adminId: string,
  userId: string,
  plan: Plan,
  added: { id: string; cohortId: string | null }[],
) {
  for (const c of plan.clashes) {
    await writeAudit(ctx, {
      action: "admin.role.revoked",
      actorId: adminId,
      entityType: "role_grant",
      entityId: c.grantId,
      after: { role: "assessor", cohortId: c.cohortId, replacedBy: userId },
    });
  }
  for (const g of added) {
    await writeAudit(ctx, {
      action: "admin.role.granted",
      actorId: adminId,
      entityType: "user",
      entityId: userId,
      after: { grantId: g.id, role: plan.role, cohortId: g.cohortId },
    });
  }
}

function needsConfirm(plan: Plan, input: GrantInput): GrantResult | null {
  if (plan.clashes.length === 0 || input.replaceAssessor) return null;
  return {
    ok: false,
    needsConfirm: plan.clashes.map(({ cohortId, cohortName, currentName }) => ({
      cohortId,
      cohortName,
      currentName,
    })),
  };
}

async function sendRoleNotice(ctx: ServerCtx, userId: string, role: GrantableRole) {
  const [u] = await ctx.db
    .select({ name: users.displayName, email: users.email })
    .from(users)
    .where(eq(users.id, userId));
  if (!u) return;
  await sendEmail(
    roleAddedEmail(u.email, u.name, ROLE_LABELS[role].toLowerCase(), `${ctx.config.appUrl}/signin`),
  );
}

/**
 * Invite a team member. A new email gets an account and a 72-hour setup link;
 * an existing account gets the role added (plus a notice email if active).
 */
export async function inviteStaff(
  ctx: ServerCtx,
  actor: AccessContext | null,
  input: GrantInput & { name: string; email: string },
): Promise<GrantResult> {
  const admin = await authorize(ctx, actor, ADMIN, "admin.inviteStaff");
  const name = input.name.trim();
  const email = input.email.trim();
  if (!name || name.length > 120) throw new OnboardingError("Enter their full name (up to 120 characters).");
  if (email.length > 254 || !EMAIL_RE.test(email)) throw new OnboardingError("Enter a valid email address.");

  const [existing] = await ctx.db
    .select({ id: users.id, status: users.status })
    .from(users)
    .where(sql`lower(${users.email}) = ${email.toLowerCase()}`)
    .limit(1);
  if (existing?.status === "suspended") throw new OnboardingError("That account is deactivated.");

  const plan = await planGrant(ctx, existing?.id ?? null, input);
  const confirm = needsConfirm(plan, input);
  if (confirm) return confirm;

  const { userId, added, updated } = await ctx.db.transaction(async (tx) => {
    let id = existing?.id;
    if (!id) {
      const [created] = await tx
        .insert(users)
        .values({ displayName: name, email, status: "invited" })
        .returning({ id: users.id });
      id = created!.id;
    }
    return { userId: id, ...(await commitGrant(tx, admin.userId, id, plan)) };
  });
  if (existing && added.length === 0 && !updated)
    throw new OnboardingError("They already have that role.");
  await auditGrants(ctx, admin.userId, userId, plan, added);

  if (existing?.status === "active") {
    await sendRoleNotice(ctx, userId, plan.role);
    return { ok: true, userId, invited: false, replaced: plan.clashes.length };
  }
  const token = await issueToken(ctx, {
    userId,
    purpose: "invitation",
    createdBy: admin.userId,
  });
  await sendEmail(invitationEmail(email, name, `${ctx.config.appUrl}/setup/${token}`));
  await writeAudit(ctx, {
    action: "admin.invite.sent",
    actorId: admin.userId,
    entityType: "user",
    entityId: userId,
    after: { role: plan.role },
  });
  return { ok: true, userId, invited: true, replaced: plan.clashes.length };
}

/** Add a role to an existing person (Manage roles → Add role). */
export async function grantRole(
  ctx: ServerCtx,
  actor: AccessContext | null,
  userId: string,
  input: GrantInput,
): Promise<GrantResult> {
  const admin = await authorize(ctx, actor, ADMIN, "admin.grantRole");
  const [user] = await ctx.db
    .select({ status: users.status })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) throw new OnboardingError("Person not found.");
  if (user.status === "suspended") throw new OnboardingError("That account is deactivated.");

  const plan = await planGrant(ctx, userId, input);
  const confirm = needsConfirm(plan, input);
  if (confirm) return confirm;

  const { added, updated } = await ctx.db.transaction((tx) =>
    commitGrant(tx, admin.userId, userId, plan),
  );
  if (added.length === 0 && !updated) throw new OnboardingError("They already have that role.");
  await auditGrants(ctx, admin.userId, userId, plan, added);
  // Invited people will see the role when they finish setup; no second email.
  if (user.status === "active") await sendRoleNotice(ctx, userId, plan.role);
  return { ok: true, userId, invited: false, replaced: plan.clashes.length };
}

/**
 * Remove one role grant. Admins can't remove their own SDP admin role, the
 * last SDP admin is never removed, and super admin isn't changed here. With
 * `deactivate`, a person left with no roles and no enrolments is deactivated.
 */
export async function revokeRole(
  ctx: ServerCtx,
  actor: AccessContext | null,
  input: { grantId: string; deactivate?: boolean },
): Promise<{ deactivated: boolean }> {
  const admin = await authorize(ctx, actor, ADMIN, "admin.revokeRole");
  const [grant] = await ctx.db
    .select({
      id: roleGrants.id,
      userId: roleGrants.userId,
      role: roleGrants.role,
      cohortId: roleGrants.cohortId,
    })
    .from(roleGrants)
    .where(eq(roleGrants.id, input.grantId));
  if (!grant) throw new OnboardingError("That role was already removed.");
  if (grant.role === "super_admin")
    throw new OnboardingError("Super admin can only be changed by the platform owner.");
  if (grant.role === "sdp_admin") {
    if (grant.userId === admin.userId)
      throw new OnboardingError("Another SDP admin must remove your SDP admin role.");
    const [others] = await ctx.db
      .select({ n: sql<number>`count(*)::int` })
      .from(roleGrants)
      .where(
        and(
          eq(roleGrants.role, "sdp_admin"),
          ne(roleGrants.userId, grant.userId),
          or(isNull(roleGrants.expiresAt), gt(roleGrants.expiresAt, ctx.now())),
        ),
      );
    if ((others?.n ?? 0) === 0) throw new OnboardingError("You can't remove the last SDP admin.");
  }

  await ctx.db.delete(roleGrants).where(eq(roleGrants.id, grant.id));
  await writeAudit(ctx, {
    action: "admin.role.revoked",
    actorId: admin.userId,
    entityType: "role_grant",
    entityId: grant.id,
    after: { userId: grant.userId, role: grant.role, cohortId: grant.cohortId },
  });

  if (!input.deactivate) return { deactivated: false };
  const [left] = await ctx.db
    .select({
      grants: sql<number>`(select count(*)::int from role_grants g where g.user_id = ${grant.userId})`,
      enrolled: sql<number>`(select count(*)::int from enrolments e where e.user_id = ${grant.userId})`,
    })
    .from(users)
    .where(eq(users.id, grant.userId));
  if (!left || left.grants > 0 || left.enrolled > 0) return { deactivated: false };
  await deactivateUser(ctx, actor, grant.userId);
  return { deactivated: true };
}

// ---------------------------------------------------------------------------
// Staff list
// ---------------------------------------------------------------------------

export const STAFF_FILTERS = ["all", ...GRANTABLE_ROLES] as const;
export type StaffFilter = (typeof STAFF_FILTERS)[number];

export type StaffGrant = {
  id: string;
  role: StaffRole;
  cohortId: string | null;
  cohortName: string | null;
  /** The cohort's course (qualification) title and start date; null for "All cohorts" and global roles. */
  courseTitle: string | null;
  cohortStartsOn: string | null;
  expiresAt: Date | null;
  expired: boolean;
};

export type StaffMember = {
  userId: string;
  name: string;
  email: string;
  /** Only people still setting up get a tag (design.md §14, 2026-12-06). */
  pending: "invited" | "expired" | null;
  deactivated: boolean;
  isLearner: boolean;
  grants: StaffGrant[];
};

export async function listStaff(
  ctx: ServerCtx,
  actor: AccessContext | null,
  filter: StaffFilter = "all",
): Promise<StaffMember[]> {
  await authorize(ctx, actor, ADMIN, "admin.listStaff");
  const now = ctx.now();
  const rows = await ctx.db
    .select({
      userId: users.id,
      name: users.displayName,
      email: users.email,
      userStatus: users.status,
      inviteExpiresAt: sql<Date | null>`(select t.expires_at from auth_tokens t where t.user_id = "users"."id" and t.purpose = 'invitation' and t.used_at is null and t.revoked_at is null order by t.created_at desc limit 1)`,
      isLearner: sql<boolean>`exists(select 1 from enrolments e where e.user_id = "users"."id")`,
      grantId: roleGrants.id,
      role: roleGrants.role,
      cohortId: roleGrants.cohortId,
      cohortName: cohorts.name,
      courseTitle: qualifications.title,
      cohortStartsOn: cohorts.startsOn,
      expiresAt: roleGrants.expiresAt,
    })
    .from(roleGrants)
    .innerJoin(users, eq(users.id, roleGrants.userId))
    .leftJoin(cohorts, eq(cohorts.id, roleGrants.cohortId))
    .leftJoin(qualifications, eq(qualifications.id, cohorts.qualificationId))
    .orderBy(users.displayName, roleGrants.role, cohorts.name);

  const byUser = new Map<string, StaffMember>();
  for (const r of rows) {
    let m = byUser.get(r.userId);
    if (!m) {
      m = {
        userId: r.userId,
        name: r.name,
        email: r.email,
        pending:
          r.userStatus !== "invited"
            ? null
            : r.inviteExpiresAt && new Date(r.inviteExpiresAt) > now
              ? "invited"
              : "expired",
        deactivated: r.userStatus === "suspended",
        isLearner: r.isLearner,
        grants: [],
      };
      byUser.set(r.userId, m);
    }
    m.grants.push({
      id: r.grantId,
      role: r.role,
      cohortId: r.cohortId,
      cohortName: r.cohortName,
      courseTitle: r.courseTitle,
      cohortStartsOn: r.cohortStartsOn,
      expiresAt: r.expiresAt,
      expired: r.expiresAt !== null && new Date(r.expiresAt) <= now,
    });
  }
  const all = [...byUser.values()];
  if (filter === "all") return all;
  return all.filter((m) =>
    m.grants.some(
      (g) => g.role === filter || (filter === "sdp_admin" && g.role === "super_admin"),
    ),
  );
}
