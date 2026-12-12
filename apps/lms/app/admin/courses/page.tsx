import Link from "next/link";
import type { Metadata } from "next";
import ui from "@/components/ui.module.css";
import {
  type AdminCourseRow,
  listCoursesForAdmin,
  listTopics,
} from "@/lib/server/catalogue";
import { requirePage } from "@/lib/server/page";
import { Icon } from "@/components/Icon";
import { IconTip } from "@/components/IconTip";
import tip from "@/components/IconTip.module.css";
import { UnpublishCourseForm } from "./CourseForms";
import { COURSE_STATUS } from "./status";
import { TopicsDialog } from "./TopicsDialog";
import styles from "./courses.module.css";
import clsx from "clsx";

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
      {/* Fixed column widths so every topic's table lines up (§14, 2026-12-09). */}
      <table className={clsx(ui.table, styles.courseTable)}>
        <caption className={ui.srOnly}>Courses: {caption}</caption>
        <colgroup>
          <col />
          <col className={styles.colCode} />
          <col className={styles.colNqf} />
          <col className={styles.colCredits} />
          <col className={styles.colStatus} />
          <col className={styles.colInterested} />
          <col className={styles.colActions} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Course</th>
            <th scope="col">QCTO code</th>
            <th scope="col">NQF</th>
            <th scope="col" className={styles.num}>
              Credits
            </th>
            <th scope="col">Status</th>
            <th scope="col" className={styles.num}>
              Interested
            </th>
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
              <td>{c.qctoCode ?? "—"}</td>
              <td>{c.nqfLevel ?? "—"}</td>
              <td className={styles.num}>{c.credits}</td>
              <td>
                {c.archived ? COURSE_STATUS.archived : COURSE_STATUS[c.status]}
              </td>
              <td className={styles.num}>
                {seesLearners ? (
                  <Link href={`/admin/courses/${c.id}`}>{c.interested}</Link>
                ) : (
                  c.interested
                )}
              </td>
              <td>
                <div className={styles.actions}>
                  {/* Icon actions with tooltips (design.md §14, 2026-12-09). */}
                  <IconTip label="Edit">
                    <Link
                      href={`/admin/courses/${c.id}/edit`}
                      className={tip.iconAction}
                      aria-label={`Edit ${c.title}`}
                    >
                      <Icon name="edit" />
                    </Link>
                  </IconTip>
                  {/* Course preview (design.md §14, 2026-12-06). */}
                  <IconTip label="Preview as learner">
                    <Link
                      href={`/preview/${c.id}`}
                      className={tip.iconAction}
                      aria-label={`Preview ${c.title} as a learner`}
                    >
                      <Icon name="observe" />
                    </Link>
                  </IconTip>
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
