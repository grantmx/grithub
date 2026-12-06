import type { Metadata } from "next";
import ui from "@/components/ui.module.css";
import { listCoursesForAdmin, listTopics } from "@/lib/server/catalogue";
import { requirePage } from "@/lib/server/page";
import { UnpublishCourseForm } from "./CourseForms";
import { COURSE_STATUS } from "./status";
import { TopicsPanel } from "./TopicsPanel";
import styles from "./courses.module.css";

export const metadata: Metadata = { title: "Courses" };

/**
 * Admin → Courses (design.md §14, 2026-11-14, 2026-12-03 and 2026-12-06): the
 * course table (open a course to edit and publish it, unpublish, interest
 * counts) with the Learn page's topics in a column beside it. Each course's
 * topic, description and course page are edited on /admin/courses/:id/edit.
 */
export default async function CoursesPage() {
  const { ctx, actor } = await requirePage("/admin/courses");
  // Interested learners are personal data: SDP admins only (not super admins).
  const seesLearners = actor.roles.has("sdp_admin");
  const [topics, courses] = await Promise.all([
    listTopics(ctx),
    listCoursesForAdmin(ctx),
  ]);
  return (
    <>
      <div className={styles.header}>
        <h1 className={ui.h1}>Courses</h1>
        <a href="/staff/content-import" className={ui.button}>
          Import a course
        </a>
      </div>
      <p className={ui.hint}>
        Learners see every listed (published) course on the Learn page, grouped
        by topic. &ldquo;I&apos;m interested&rdquo; only records interest; it
        never enrols anyone.
      </p>

      <div className={styles.layout}>
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <caption className={ui.srOnly}>Courses</caption>
            <thead>
              <tr>
                <th scope="col">Course</th>
                <th scope="col">NQF</th>
                <th scope="col">Status</th>
                <th scope="col">Interested</th>
                <th scope="col">
                  <span className={ui.srOnly}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {courses.length === 0 ? (
                <tr>
                  <td colSpan={5} className={ui.muted}>
                    No courses yet. Use Import a course to add one.
                  </td>
                </tr>
              ) : null}
              {courses.map((c) => (
                <tr key={c.id}>
                  <td>
                    <a href={`/admin/courses/${c.id}/edit`}>{c.title}</a>
                  </td>
                  <td>{c.kind === "short_course" ? "Short course" : c.nqfLevel}</td>
                  <td>{c.archived ? COURSE_STATUS.archived : COURSE_STATUS[c.status]}</td>
                  <td>
                    {seesLearners ? (
                      <a href={`/admin/courses/${c.id}`}>{c.interested}</a>
                    ) : (
                      c.interested
                    )}
                  </td>
                  <td>
                    <div className={styles.actions}>
                      <a
                        href={`/admin/courses/${c.id}/edit`}
                        aria-label={`Edit ${c.title}`}
                      >
                        Edit
                      </a>
                      {!c.archived && c.status === "active" ? (
                        <UnpublishCourseForm courseId={c.id} title={c.title} />
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <TopicsPanel
          topics={topics.map((t) => ({ id: t.id, name: t.name, courses: t.courses }))}
        />
      </div>
    </>
  );
}
