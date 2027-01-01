import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ui from "@/components/ui.module.css";
import { Alert } from "@/components/Alert";
import { readImportedNotice } from "@/lib/contentImport/importedNotice";
import { courseBookPanel } from "@/lib/server/courseBook";
import { listCoursesForAdmin, listTopics } from "@/lib/server/catalogue";
import { isUuid } from "@/lib/server/input";
import { getMonthlyPanel } from "@/lib/server/monthlyGroups";
import { listAssessmentCentres } from "@/lib/server/onboarding";
import { requirePage } from "@/lib/server/page";
import { CourseBookForm } from "../../CourseBookForm";
import { CourseListingForm, PublishCourseForm } from "../../CourseForms";
import { CoursePageForm } from "../../CoursePageForm";
import { FundisaForm } from "../../FundisaForm";
import { MonthlyGroupsPanel } from "../../MonthlyGroupsPanel";
import styles from "../../courses.module.css";
import { COURSE_STATUS } from "../../status";

export const metadata: Metadata = { title: "Edit course" };

/**
 * Admin → Courses → one course (design.md §14, 2026-12-06): one column of
 * panels, one per save (2026-12-17): the course page (cover, overview,
 * price), Fundisa (welcome, recording, coding partner), the digital book, then publish (drafts) or its Learn card's topic
 * and description, then monthly groups (SDP admins). Reached from the course
 * title or "Edit" in the list.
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
    fundisaSaved?: string;
    fundisaError?: string;
    course?: string;
    /** Set when Import a course lands here (lib/contentImport/importedNotice). */
    imported?: string;
    type?: string;
    kept?: string;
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
  const fundisaStatus =
    sp.fundisaSaved === course.id
      ? ({ ok: true, message: "Fundisa's settings saved." } as const)
      : sp.course === course.id && typeof sp.fundisaError === "string"
        ? ({ ok: false, error: sp.fundisaError.slice(0, 300) } as const)
        : null;
  const publishable = !course.archived && course.status !== "active";
  // Interested learners are personal data: SDP admins only (not super admins).
  const seesLearners = actor.roles.has("sdp_admin");
  // Monthly groups name staff and count learners: SDP admins only (ADR-025).
  const [monthly, centres] = seesLearners
    ? await Promise.all([getMonthlyPanel(ctx, actor, course.id), listAssessmentCentres(ctx)])
    : [null, []];
  const imported = readImportedNotice(sp);
  const book = await courseBookPanel(ctx, actor, course.id);
  return (
    // One shell panel per block on the grey page, not the shell's single
    // panel (design.md §14, 2026-12-17; as Content review, 2026-12-09).
    <div className={ui.stack} data-own-panels="">
      <header className={styles.section}>
        <p style={{ margin: 0 }}>
          <Link href="/admin/courses">← Courses</Link>
        </p>
        <div
          className={ui.row}
          style={{ justifyContent: "space-between", alignItems: "center" }}
        >
          <h1 className={ui.h1}>{course.title}</h1>
          {/* Course preview (design.md §14, 2026-12-06). */}
          {/* Red primary, like the saves (§14, 2026-12-17). */}
          <Link href={`/preview/${course.id}`} className={ui.button}>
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
      </header>

      {/* Upload confirmation (design.md §14, 2027-01-01). */}
      {imported ? (
        <Alert tone="success" stay role="status" as="div">
          <p>
            Saved {course.title}
            {imported.update ? " (update)" : ""} as a draft. Everything new or
            changed stays a draft until{" "}
            {imported.shortCourse
              ? "an SDP admin approves the course."
              : "an assessor and a moderator approve it."}
            {imported.keptLmsEdits > 0
              ? ` ${imported.keptLmsEdits} item(s) edited in the LMS were kept.`
              : ""}
          </p>
          {publishable ? (
            <p>
              Finish the course details below, then publish. Each lesson opens
              to learners only once it&apos;s approved.
            </p>
          ) : null}
          <p>
            <Link href="/staff/content-review">Open Content review</Link>
          </p>
        </Alert>
      ) : null}

      {/* One column, one panel per save (design.md §14, 2026-12-17). */}
      <div className={styles.section}>
        <CoursePageForm course={course} initial={pageStatus} />
      </div>

      <div className={styles.section}>
        <FundisaForm course={course} initial={fundisaStatus} />
      </div>

      <div className={styles.section}>
        <CourseBookForm courseId={course.id} panel={book} />
      </div>

      <section className={styles.section} aria-labelledby="listing-heading">
        <h2 id="listing-heading" className={ui.h2}>
          {publishable ? "Publish" : "Learn card"}
        </h2>
        {publishable ? (
          <PublishCourseForm course={course} topics={topics} />
        ) : (
          <CourseListingForm course={course} topics={topics} />
        )}
      </section>

      {monthly ? (
        <div className={styles.section}>
          <MonthlyGroupsPanel
            qualificationId={course.id}
            paid={course.priceCents !== null}
            panel={monthly}
            centres={centres}
          />
        </div>
      ) : null}
    </div>
  );
}
