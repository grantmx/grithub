import type { AccessContext } from "@/lib/access";
import ui from "../ui.module.css";

/**
 * Course preview marker (design.md §14, 2026-12-06): a small "Preview" chip
 * next to the page title, so screenshots look like the learner's page.
 */
export function PreviewChip() {
  return (
    <span
      className={ui.chip}
      style={{ verticalAlign: "middle", marginInlineStart: "var(--space-2)" }}
      title="Course preview: nothing you do here is saved"
    >
      Preview
    </span>
  );
}

/** Where "Exit preview" goes: the course's edit page for publishers, else Content review. */
export function previewExit(
  actor: AccessContext,
  qualificationId: string,
): { href: string; label: string } {
  return actor.roles.has("sdp_admin") || actor.roles.has("super_admin")
    ? { href: `/admin/courses/${qualificationId}/edit`, label: "Exit preview" }
    : { href: "/staff/content-review", label: "Exit preview" };
}
