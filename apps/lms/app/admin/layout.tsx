import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell, type NavGroup } from "@/components/AppShell";
import { LEARNER_VIEW_GROUP, areaLinks } from "@/lib/shellLinks";
import { requirePage } from "@/lib/server/page";
import { shellState } from "@/lib/server/shell";

/** Admin sidebar: its own links, in the shared shell (design.md §14, 2026-12-05). */
const ADMIN_NAV: NavGroup[] = [
  {
    label: "Admin",
    items: [
      { href: "/admin/people", label: "People", icon: "people" },
      { href: "/admin/cohorts", label: "Cohorts", icon: "cohorts" },
      // Monthly groups report (ADR-025, design.md §14 2026-12-15).
      { href: "/admin/intakes", label: "Intakes", icon: "analytics" },
      { href: "/admin/courses", label: "Courses", icon: "courses" },
      // Digital library manager (design.md §14, 2026-12-15).
      { href: "/admin/library", label: "Library", icon: "library" },
      // Orders and paid seats (design.md §14, 2026-12-13).
      { href: "/admin/orders", label: "Orders", icon: "orders" },
      { href: "/admin/certificates", label: "Certificates", icon: "done" },
      { href: "/admin/assessments", label: "Assessments", icon: "assessment" },
      { href: "/admin/practical", label: "Practical tasks", icon: "practical" },
      { href: "/admin/form5", label: "Form 5 readiness", icon: "checklist" },
      { href: "/admin/qcto", label: "QCTO submissions", icon: "qcto" },
    ],
  },
  LEARNER_VIEW_GROUP,
];

/** Super admin only (no SDP admin): publishing. */
const PUBLISHER_NAV: NavGroup[] = [
  {
    label: "Publishing",
    items: [
      { href: "/admin/courses", label: "Courses", icon: "courses" },
      { href: "/admin/library", label: "Library", icon: "library" },
      { href: "/staff/content-review", label: "Content review", icon: "contentReview" },
      { href: "/staff/content-import", label: "Import a course", icon: "upload" },
    ],
  },
  LEARNER_VIEW_GROUP,
];

export const metadata: Metadata = { title: "Admin" };

// Admin area: /admin/… (SDP admin + passkey; enforced in proxy, here, and in every action).
export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Super admins without SDP admin reach only Admin → Courses (design.md §14,
  // 2026-12-05); each page checks its own route again.
  const { ctx, actor } = await requirePage("/admin/courses");
  const nav = actor.roles.has("sdp_admin") ? ADMIN_NAV : PUBLISHER_NAV;
  const state = await shellState(ctx, actor);
  return (
    <AppShell {...state} area="admin" nav={nav} menuLinks={areaLinks(actor.roles, "admin")}>
      {children}
    </AppShell>
  );
}
