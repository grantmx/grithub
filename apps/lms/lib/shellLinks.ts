import type { MenuLink, NavGroup, ShellArea } from "@/components/AppShell";
import type { StaffRole } from "@/lib/access";

/** Roles that can open the Staff area (/staff); evaluators only see evidence pages. */
const STAFF_AREA_ROLES: readonly StaffRole[] = [
  "facilitator",
  "assessor",
  "moderator",
  "sdp_admin",
  "super_admin",
];

/**
 * Avatar-menu links between the learner, staff and admin screens
 * (design.md §14, 2026-12-05). Learners get none.
 */
export function areaLinks(
  roles: ReadonlySet<StaffRole>,
  area: ShellArea,
): MenuLink[] {
  const staff = STAFF_AREA_ROLES.some((r) => roles.has(r));
  const links: MenuLink[] = [];
  if (area !== "learner")
    links.push({ href: "/", label: "Learner view", icon: "switchArea" });
  if (area !== "staff") {
    if (staff) links.push({ href: "/staff", label: "Staff area", icon: "switchArea" });
    else if (roles.has("external_evaluator"))
      links.push({ href: "/staff/evidence", label: "Evidence", icon: "evidence" });
  }
  if (area !== "admin" && roles.has("sdp_admin"))
    // Straight to People: /admin only redirects there (one round trip fewer).
    links.push({ href: "/admin/people", label: "Admin", icon: "switchArea" });
  else if (area !== "admin" && roles.has("super_admin"))
    links.push({ href: "/admin/courses", label: "Admin", icon: "switchArea" });
  return links;
}

/** The last sidebar group on staff and admin screens: back to the learner screens. */
export const LEARNER_VIEW_GROUP: NavGroup = {
  items: [{ href: "/", label: "Learner view", icon: "switchArea" }],
};
