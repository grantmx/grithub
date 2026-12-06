import type { Metadata } from "next";
import ui from "@/components/ui.module.css";
import { listCoursesForAdmin, listTopics } from "@/lib/server/catalogue";
import { requirePage } from "@/lib/server/page";
import {
  CourseListingForm,
  DeleteTopicForm,
  PublishCourseForm,
  TopicForm,
  UnpublishCourseForm,
} from "./CourseForms";

export const metadata: Metadata = { title: "Courses" };

const STATUS = {
  draft: "Draft (not listed)",
  active: "Listed",
  archived: "Archived (not listed)",
} as const;

/**
 * Admin → Courses (design.md §14, 2026-11-14 and 2026-12-03): import, publish
 * and unpublish, topics for the Learn page's browse list, each course's topic
 * and description, and interest counts.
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
      <h1 className={ui.h1}>Courses</h1>
      <p className={ui.hint}>
        Learners see every listed (published) course on the Learn page, grouped
        by topic. &ldquo;I&apos;m interested&rdquo; only records interest; it
        never enrols anyone.
      </p>
      <p>
        <a href="/staff/content-import" className={ui.button}>
          Import a course
        </a>
      </p>

      <h2 className={ui.h2}>Topics</h2>
      {topics.length === 0 ? (
        <p className={ui.muted}>
          No topics yet. Courses show under &ldquo;Other courses&rdquo;.
        </p>
      ) : (
        <ul className={ui.stack} style={{ listStyle: "none", padding: 0 }}>
          {topics.map((t) => (
            <li key={t.id}>
              <TopicForm topic={t} />
              <p className={ui.hint}>
                {t.courses} {t.courses === 1 ? "course" : "courses"}
              </p>
              <DeleteTopicForm topicId={t.id} name={t.name} />
            </li>
          ))}
        </ul>
      )}
      <h3 className={ui.h2}>Add a topic</h3>
      <TopicForm />
      <p className={ui.hint}>
        Lower positions show first; topics with the same position sort by name.
      </p>

      <h2 className={ui.h2}>Courses</h2>
      <div className={ui.tableWrap}>
        <table className={ui.table}>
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
                <td>{c.title}</td>
                <td>{c.kind === "short_course" ? "Short course" : c.nqfLevel}</td>
                <td>{c.archived ? STATUS.archived : STATUS[c.status]}</td>
                <td>
                  {seesLearners ? <a href={`/admin/courses/${c.id}`}>{c.interested}</a> : c.interested}
                </td>
                <td>
                  {c.archived ? null : c.status === "active" ? (
                    <UnpublishCourseForm courseId={c.id} title={c.title} />
                  ) : (
                    <a href={`#course-${c.id}`}>Publish…</a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className={ui.h2}>Topic and description</h2>
      <ul className={ui.stack} style={{ listStyle: "none", padding: 0 }}>
        {courses.map((c) => (
          <li key={c.id} id={`course-${c.id}`} style={{ maxWidth: "64rem" }}>
            <h3 className={ui.h2}>{c.title}</h3>
            {!c.archived && c.status !== "active" ? (
              <PublishCourseForm course={c} topics={topics} />
            ) : (
              <CourseListingForm course={c} topics={topics} />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
