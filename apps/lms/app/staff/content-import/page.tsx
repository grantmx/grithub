import type { Metadata } from "next";
import ui from "@/components/ui.module.css";
import { listTopics } from "@/lib/server/catalogue";
import { requirePage } from "@/lib/server/page";
import { ImportCourse } from "./ImportCourse";

export const metadata: Metadata = { title: "Import a course" };

/**
 * Staff → Import a course (design.md §14, 2026-12-03; docs/lms/content-import.md).
 * SDP admins and super admins import; SDP admins and super admins publish.
 */
export default async function ContentImportPage() {
  const { ctx, actor } = await requirePage("/staff/content-import");
  const canPublish = actor.roles.has("sdp_admin") || actor.roles.has("super_admin");
  const topics = canPublish
    ? (await listTopics(ctx)).map((t) => ({ id: t.id, name: t.name }))
    : [];
  return (
    <>
      <h1 className={ui.h1}>Import a course</h1>
      <p className={ui.hint}>
        The package is checked first and nothing is saved until you press
        Save as draft. Saved lessons, questions and briefs stay drafts until
        they are approved in Content review. Drag the course folder Claude produced (for example
        SP-220373-js-programmer), or a .zip of it, onto the box below. It is checked as soon as you drop it.
      </p>
      <ImportCourse canPublish={canPublish} topics={topics} />
    </>
  );
}
