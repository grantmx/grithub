import Link from "next/link";
import type { Metadata } from "next";
import ui from "@/components/ui.module.css";
import {
  type AdminCourseRow,
  listCoursesForAdmin,
  listTopics,
} from "@/lib/server/catalogue";
import { requirePage } from "@/lib/server/page";
import { UnpublishCourseForm } from "./CourseForms";
import { COURSE_STATUS } from "./status";
import { TopicsDialog } from "./TopicsDialog";
import styles from "./courses.module.css";

export const metadata: Metadata = { title: "Courses" };

/**
 * Admin → Courses (design.md §14, 2026-11-14, 2026-12-03 and 2026-12-06):
 * Topics and Import a course at the top right; then one course table per
 * topic, in the order learners see them on Learn (a course with several
 * topics is in each of their tables), and "Other courses" (no topic) last. Open a course to edit and publish it; each course's topic,
 * description and course page are edited on /admin/courses/:id/edit.
 */
export default async function CoursesPage() {
  const { ctx, actor } = await requirePage("/admin/courses");
  // Interested learners are personal data: SDP admins only (not super admins).
  const seesLearners = actor.roles.has("sdp_admin");
  const [topics, courses] = await Promise.all([
    listTopics(ctx),
    listCoursesForAdmin(ctx),
  ]);

  const known = new Set(topics.map((t) => t.id));
  const groups = [
    ...topics.map((t) => ({
      id: t.id,
      name: t.name,
      courses: courses.filter((c) => c.topicIds.includes(t.id)),
    })),
    {
      id: "other",
      name: "Other courses",
      courses: courses.filter((c) => !c.topicIds.some((t) => known.has(t))),
    },
  ].filter((g) => g.courses.length > 0);

  return (
    <>
      <div className={styles.header}>
        <h1 className={ui.h1} style={{ margin: 0 }}>
          Courses
        </h1>
        <div className={ui.row}>
          <TopicsDialog
            topics={topics.map((t) => ({
              id: t.id,
              name: t.name,
              courses: t.courses,
            }))}
          />
          <Link href="/staff/content-import" className={ui.button}>
            Import a course
          </Link>
        </div>
      </div>
      <p className={ui.hint}>
        Learners see every listed (published) course on the Learn page, grouped
        by topic in this order. &ldquo;I&apos;m interested&rdquo; only records
        interest; it never enrols anyone.
      </p>

      {groups.length === 0 ? (
        <p className={ui.muted}>
          No courses yet. Use Import a course to add one.
        </p>
      ) : null}

      {groups.map((g) => (
        <section
          key={g.id}
          className={styles.topicGroup}
          aria-labelledby={`topic-${g.id}`}
        >
          <h2 id={`topic-${g.id}`} className={ui.h2}>
            {g.name}
          </h2>
          <CourseTable
            courses={g.courses}
            seesLearners={seesLearners}
            caption={g.name}
          />
        </section>
      ))}
    </>
  );
}

function CourseTable({
  courses,
  seesLearners,
  caption,
}: {
  courses: AdminCourseRow[];
  seesLearners: boolean;
  caption: string;
}) {
  return (
    <div className={ui.tableWrap}>
      <table className={ui.table}>
        <caption className={ui.srOnly}>Courses: {caption}</caption>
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
          {courses.map((c) => (
            <tr key={c.id}>
              <td>
                <Link href={`/admin/courses/${c.id}/edit`}>{c.title}</Link>
              </td>
              <td>{c.kind === "short_course" ? "Short course" : c.nqfLevel}</td>
              <td>
                {c.archived ? COURSE_STATUS.archived : COURSE_STATUS[c.status]}
              </td>
              <td>
                {seesLearners ? (
                  <Link href={`/admin/courses/${c.id}`}>{c.interested}</Link>
                ) : (
                  c.interested
                )}
              </td>
              <td>
                <div className={styles.actions}>
                  <Link
                    href={`/admin/courses/${c.id}/edit`}
                    aria-label={`Edit ${c.title}`}
                  >
                    Edit
                  </Link>
                  {/* Course preview (design.md §14, 2026-12-06). */}
                  <Link
                    href={`/preview/${c.id}`}
                    aria-label={`Preview ${c.title} as a learner`}
                  >
                    Preview as learner
                  </Link>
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
  );
}
