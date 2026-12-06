import type { StaffRole } from "@/lib/access";

/**
 * Staff role names and grant rules shared by the Admin → People → Staff
 * screens and lib/server/staff.ts (design.md §14, 2026-12-06). Pure: safe to
 * import from client components.
 */

/** Roles an SDP admin can grant on screen. Super admin is database-owner only. */
export const GRANTABLE_ROLES = [
  "facilitator",
  "assessor",
  "moderator",
  "external_evaluator",
  "sdp_admin",
] as const satisfies readonly StaffRole[];
export type GrantableRole = (typeof GRANTABLE_ROLES)[number];

export const isGrantableRole = (r: string): r is GrantableRole =>
  (GRANTABLE_ROLES as readonly string[]).includes(r);

export const ROLE_LABELS: Record<StaffRole, string> = {
  facilitator: "Facilitator",
  assessor: "Assessor",
  moderator: "Moderator",
  external_evaluator: "External evaluator",
  sdp_admin: "SDP admin",
  super_admin: "Super admin",
};

/** Roles that never name a cohort. */
export const GLOBAL_ROLES: readonly StaffRole[] = ["sdp_admin", "external_evaluator", "super_admin"];

/** Roles that may be granted for "All cohorts" (a null cohort). */
export const ALL_COHORTS_ROLES: readonly StaffRole[] = ["facilitator", "moderator"];

const dayFmt = new Intl.DateTimeFormat("en-ZA", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** One grant as a chip label: "Assessor · 2027-A", "Moderator · All cohorts", "External evaluator · until 12 Dec 2026". */
export function grantLabel(g: {
  role: StaffRole;
  cohortName: string | null;
  expiresAt: Date | string | null;
  expired?: boolean;
}): string {
  const name = ROLE_LABELS[g.role];
  if (g.role === "external_evaluator") {
    if (g.expired) return `${name} · expired`;
    return g.expiresAt ? `${name} · until ${dayFmt.format(new Date(g.expiresAt))}` : name;
  }
  if (GLOBAL_ROLES.includes(g.role)) return name;
  return `${name} · ${g.cohortName ?? "All cohorts"}`;
}
