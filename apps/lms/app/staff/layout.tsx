import type { Metadata } from "next";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppShell, type NavGroup } from "@/components/AppShell";
import type { IconName } from "@/components/icons.generated";
import { LEARNER_VIEW_GROUP, areaLinks } from "@/lib/shellLinks";
import { shellState } from "@/lib/server/shell";
import { atRiskCount } from "@/lib/server/atRisk";
import { openReportCount } from "@/lib/server/contentReports";
import { unreadStaffConversations } from "@/lib/server/messages";
import { unseenFeedbackCount } from "@/lib/server/moderation";
import { overdueTicketCount } from "@/lib/server/tickets";
import { getActor, getServerCtx } from "@/lib/server/request";

export const metadata: Metadata = { title: "Staff" };

/** Sidebar icon per destination (design.md §14, 2026-12-05). */
const ICONS: Record<string, IconName> = {
  "/staff/learners": "people",
  "/staff/progress": "progress",
  "/staff/announcements": "announcements",
  "/staff/discussions": "discussions",
  "/staff/messages": "messages",
  "/staff/tickets": "tickets",
  "/staff/reports": "report",
  "/staff/sessions": "session",
  "/staff/section-notes": "sectionNotes",
  "/staff/library": "library",
  "/staff/assessment-days": "calendar",
  "/staff/marking": "marking",
  "/staff/content-review": "contentReview",
  "/staff/moderation-feedback": "feedback",
  "/staff/analytics": "analytics",
  "/staff/moderation": "moderation",
  "/staff/materials": "materials",
  "/staff/appeals": "appeals",
  "/staff/evidence": "evidence",
  "/staff/evidence/communication": "history",
  "/staff/evidence/form5": "checklist",
  "/admin/people": "people",
  "/admin/courses": "courses",
};

type Draft = { label: string; items: { href: string; label: string; badge?: number }[] };

// Staff area: /staff/… (roles enforced per route in proxy.ts / lib/access.ts).
// Same shell as learners (design.md §14, 2026-12-05).
export default async function StaffLayout({
  children,
}: {
  children: ReactNode;
}) {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  if (!actor) redirect("/signin");
  const groups: Draft[] = [];
  const isFacilitator = actor.roles.has("facilitator");
  // Super admins get their publishing links in one Publishing group, so they
  // are left out of the other groups (design.md §14, 2026-12-05).
  const publisher = actor.roles.has("super_admin");
  const facilitatorGroup = isFacilitator || actor.roles.has("sdp_admin");
  const isAssessor = actor.roles.has("assessor");
  // Every badge count and the shell state run at once: one round of queries,
  // not one after another (each count is a separate database round trip).
  const [unreadMessages, atRisk, overdue, reports, unseen, state] = await Promise.all([
    // Direct messages: facilitators and assessors only (design.md §14, 2026-11-08).
    isFacilitator || isAssessor ? unreadStaffConversations(ctx, actor.userId) : 0,
    facilitatorGroup ? atRiskCount(ctx, actor) : 0,
    facilitatorGroup ? overdueTicketCount(ctx, actor) : 0,
    facilitatorGroup ? openReportCount(ctx, actor) : 0,
    isAssessor ? unseenFeedbackCount(ctx, actor.userId) : 0,
    shellState(ctx, actor),
  ]);
  // Everyone with cohort work sees their own learners first (2026-12-08);
  // other staff members are an Admin → People matter, not a staff link.
  if (isFacilitator || isAssessor || actor.roles.has("moderator") || actor.roles.has("sdp_admin"))
    groups.push({ label: "", items: [{ href: "/staff/learners", label: "My learners" }] });
  if (facilitatorGroup) {
    groups.push({
      label: "Facilitator",
      items: [
        { href: "/staff/progress", label: "Learner progress", badge: atRisk || undefined },
        { href: "/staff/announcements", label: "Announcements" },
        { href: "/staff/discussions", label: "Discussions" },
        ...(isFacilitator ? [{ href: "/staff/messages", label: "Messages", badge: unreadMessages || undefined }] : []),
        { href: "/staff/tickets", label: "Support tickets", badge: overdue || undefined },
        { href: "/staff/reports", label: "Reports", badge: reports || undefined },
        { href: "/staff/sessions", label: "Live sessions" },
        { href: "/staff/section-notes", label: "Section notes" },
        // Library manager (design.md §14, 2026-12-15); admins also have Admin → Library.
        { href: "/staff/library", label: "Library" },
        { href: "/staff/assessment-days", label: "Assessment days" },
      ],
    });
  }
  if (isAssessor) {
    groups.push({
      label: "Assessor",
      items: [
        { href: "/staff/marking", label: "Marking queue" },
        // Assessors review courses; importing is for admins (2026-12-08).
        ...(publisher ? [] : [{ href: "/staff/content-review", label: "Content review" }]),
        ...(isFacilitator ? [] : [{ href: "/staff/messages", label: "Messages", badge: unreadMessages || undefined }]),
        { href: "/staff/moderation-feedback", label: "Moderation feedback", badge: unseen || undefined },
        { href: "/staff/assessment-days", label: "Assessment days" },
        { href: "/staff/analytics", label: "Question analytics" },
      ],
    });
  }
  if (actor.roles.has("moderator"))
    groups.push({
      label: "Moderator",
      items: [
        { href: "/staff/moderation", label: "Moderation sample" },
        ...(publisher ? [] : [{ href: "/staff/content-review?as=moderator", label: "Content review" }]),
        { href: "/staff/materials", label: "Assessment materials" },
        { href: "/staff/appeals", label: "Appeals" },
        { href: "/staff/analytics", label: "Question analytics" },
      ],
    });
  if (publisher)
    groups.push({
      label: "Publishing",
      items: [
        { href: "/staff/content-review", label: "Content review" },
        // Import a course is not in the Staff sidebar; it starts from Admin → Courses (design.md §14, 2026-12-09).
        { href: "/admin/courses", label: "Courses" },
      ],
    });
  if (actor.roles.has("external_evaluator") || actor.roles.has("sdp_admin")) {
    groups.push({
      label: "Evidence",
      items: [
        { href: "/staff/evidence", label: "Evidence" },
        { href: "/staff/evidence/communication", label: "Communication log" },
        { href: "/staff/evidence/form5", label: "Form 5 readiness" },
      ],
    });
  }
  if (actor.roles.has("sdp_admin"))
    groups.push({
      label: "Admin",
      items: [
        // Read-only overview; reviewers already have it in their own menu.
        ...(publisher || actor.roles.has("assessor") || actor.roles.has("moderator") ? [] : [{ href: "/staff/content-review", label: "Content review" }]),
      ],
    });
  const nav: NavGroup[] = [
    ...groups.filter((g) => g.items.length > 0).map((g) => ({
      label: g.label || undefined,
      items: g.items.map((i) => ({ ...i, icon: ICONS[i.href.split("?")[0] ?? i.href] ?? "more" })),
    })),
    LEARNER_VIEW_GROUP,
  ];
  return (
    <AppShell {...state} area="staff" nav={nav} menuLinks={areaLinks(actor.roles, "staff")}>
      {children}
    </AppShell>
  );
}
