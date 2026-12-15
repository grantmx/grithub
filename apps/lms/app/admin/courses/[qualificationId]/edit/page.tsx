import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ui from "@/components/ui.module.css";
import { listCoursesForAdmin, listTopics } from "@/lib/server/catalogue";
import { isUuid } from "@/lib/server/input";
import { getMonthlyPanel } from "@/lib/server/monthlyGroups";
import { listAssessmentCentres } from "@/lib/server/onboarding";
import { requirePage } from "@/lib/server/page";
import { CourseListingForm, PublishCourseForm } from "../../CourseForms";
import { CoursePageForm } from "../../CoursePageForm";
import { MonthlyGroupsPanel } from "../../MonthlyGroupsPanel";
import styles from "../../courses.module.css";
import { COURSE_STATUS } from "../../status";

export const metadata: Metadata = { title: "Edit course" };

/**
 * Admin → Courses → one course (design.md §14, 2026-12-06): the course
 * page's cover, overview and price on the left, and publish (drafts) or its
 * Learn card's topic and description on the right (2026-12-11). Reached from the course title or "Edit" in the list.
 */
export default async function EditCoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ qualificationId: string }>;
  /** Outcome of a course-page save without JavaScript (/api/admin/course-page). */
  searchParams: Promise<{
    pageSaved?: string;
    pageError?: string;
    course?: string;
  }>;
}) {
  const { qualificationId } = await params;
  const { ctx, actor } = await requirePage(
    `/admin/courses/${qualificationId}/edit`,
  );
  if (!isUuid(qualificationId)) notFound();
  const sp = await searchParams;
  const [topics, courses] = await Promise.all([
    listTopics(ctx),
    listCoursesForAdmin(ctx),
  ]);
  const course = courses.find((c) => c.id === qualificationId);
  if (!course) notFound();
  const pageStatus =
    sp.pageSaved === course.id
      ? ({ ok: true, message: "Course page saved." } as const)
      : sp.course === course.id && typeof sp.pageError === "string"
        ? ({ ok: false, error: sp.pageError.slice(0, 300) } as const)
        : null;
  const publishable = !course.archived && course.status !== "active";
  // Interested learners are personal data: SDP admins only (not super admins).
  const seesLearners = actor.roles.has("sdp_admin");
  // Monthly groups name staff and count learners: SDP admins only (ADR-025).
  const [monthly, centres] = seesLearners
    ? await Promise.all([getMonthlyPanel(ctx, actor, course.id), listAssessmentCentres(ctx)])
    : [null, []];
  return (
    <div className={ui.stack}>
      <p>
        <Link href="/admin/courses">← Courses</Link>
      </p>
      <div>
        <div
          className={ui.row}
          style={{ justifyContent: "space-between", alignItems: "center" }}
        >
          <h1 className={ui.h1}>{course.title}</h1>
          {/* Course preview (design.md §14, 2026-12-06). */}
          <Link href={`/preview/${course.id}`} className={ui.secondary}>
            Preview as learner
          </Link>
        </div>
        <p className={ui.hint}>
          {course.archived
            ? COURSE_STATUS.archived
            : COURSE_STATUS[course.status]}
          {" · "}
          {seesLearners ? (
            <Link href={`/admin/courses/${course.id}`}>
              {course.interested} interested
            </Link>
          ) : (
            `${course.interested} interested`
          )}
        </p>
      </div>

      {/* Two columns from 1024px: course page left, Learn card right
          (design.md §14, 2026-12-11); stacked, course page first. */}
      <div className={styles.editLayout}>
        <CoursePageForm course={course} initial={pageStatus} />

        <section className={ui.stack} aria-labelledby="listing-heading">
          <h2 id="listing-heading" className={ui.h2}>
            {publishable ? "Publish" : "Learn card"}
          </h2>
          {publishable ? (
            <PublishCourseForm course={course} topics={topics} />
          ) : (
            <CourseListingForm course={course} topics={topics} />
          )}
        </section>
      </div>

      {monthly ? (
        <MonthlyGroupsPanel
          qualificationId={course.id}
          paid={course.priceCents !== null}
          panel={monthly}
          centres={centres}
        />
      ) : null}
    </div>
  );
}
