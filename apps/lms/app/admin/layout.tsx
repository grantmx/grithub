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
      { href: "/admin/courses", label: "Courses", icon: "courses" },
      { href: "/admin/assessments", label: "Assessments", icon: "assessment" },
      { href: "/admin/practical", label: "Practical tasks", icon: "practical" },
      { href: "/admin/form5", label: "Form 5 readiness", icon: "checklist" },
      { href: "/admin/qcto", label: "QCTO submissions", icon: "qcto" },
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
  const { ctx, actor } = await requirePage("/admin");
  const state = await shellState(ctx, actor);
  return (
    <AppShell {...state} area="admin" nav={ADMIN_NAV} menuLinks={areaLinks(actor.roles, "admin")}>
      {children}
    </AppShell>
  );
}
