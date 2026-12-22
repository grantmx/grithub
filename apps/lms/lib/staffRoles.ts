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

// ---------------------------------------------------------------------------
// Roles column and modal (design.md §14, 2026-12-22)
// ---------------------------------------------------------------------------

/** The shape the roles column needs from a grant. */
export type RoleGrantInput = {
  id: string;
  role: StaffRole;
  cohortId: string | null;
  cohortName: string | null;
  courseTitle: string | null;
  cohortStartsOn: string | null;
  expiresAt: Date | string | null;
  expired?: boolean;
};

export type RoleSection = {
  role: StaffRole;
  label: string;
  /** Short text for the chip in the table: "Facilitator · 16", "Moderator · All cohorts + 2". */
  chip: string;
  /** Granted for every cohort (a null cohort). */
  allCohorts: boolean;
  /** Specific cohorts, grouped under their course: courses A–Z, cohorts newest start first. */
  courses: { title: string; cohorts: { id: string; name: string }[] }[];
  cohortCount: number;
  /** Evaluator access has a last day; null for other roles. */
  detail: string | null;
};

const ROLE_ORDER: readonly StaffRole[] = [
  "super_admin",
  "sdp_admin",
  "facilitator",
  "assessor",
  "moderator",
  "external_evaluator",
];

/** Group a person's grants by role, for the Roles chips and the roles modal. */
export function groupGrantsByRole(grants: readonly RoleGrantInput[]): RoleSection[] {
  const sections: RoleSection[] = [];
  for (const role of ROLE_ORDER) {
    const mine = grants.filter((g) => g.role === role);
    if (mine.length === 0) continue;
    const label = ROLE_LABELS[role];
    const global = GLOBAL_ROLES.includes(role);
    const allCohorts = !global && mine.some((g) => g.cohortId === null);
    const specific = global ? [] : mine.filter((g) => g.cohortId !== null);
    const byCourse = new Map<string, { id: string; name: string; startsOn: string }[]>();
    for (const g of specific) {
      const title = g.courseTitle ?? "Other";
      const list = byCourse.get(title) ?? [];
      list.push({ id: g.id, name: g.cohortName ?? "", startsOn: g.cohortStartsOn ?? "" });
      byCourse.set(title, list);
    }
    const courses = [...byCourse.entries()]
      .sort(([a], [b]) => a.localeCompare(b, "en"))
      .map(([title, list]) => ({
        title,
        cohorts: list
          .sort((a, b) => b.startsOn.localeCompare(a.startsOn) || a.name.localeCompare(b.name, "en"))
          .map(({ id, name }) => ({ id, name })),
      }));
    let chip = label;
    let detail: string | null = null;
    if (role === "external_evaluator") {
      const g = mine[0]!;
      detail = g.expired
        ? "Expired"
        : g.expiresAt
          ? `Until ${dayFmt.format(new Date(g.expiresAt))}`
          : null;
      chip = g.expired ? `${label} · expired` : label;
    } else if (!global) {
      chip = allCohorts
        ? `${label} · All cohorts${specific.length > 0 ? ` + ${specific.length}` : ""}`
        : `${label} · ${specific.length}`;
    }
    sections.push({ role, label, chip, allCohorts, courses, cohortCount: specific.length, detail });
  }
  return sections;
}
