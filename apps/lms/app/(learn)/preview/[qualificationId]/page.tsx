import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { PreviewChip, previewExit } from "@/components/learn/PreviewChip";
import { DigitalBook } from "@/components/learn/DigitalBook";
import { GuideDownload } from "@/components/learn/GuideDownload";
import { FundisaOrb } from "@/components/learn/FundisaOrb";
import styles from "@/components/learn/learn.module.css";
import { spokenDuration } from "@/lib/fundisa";
import { welcomePlayedKey } from "@/lib/courseWelcome";
import { welcomeForCourse } from "@/lib/server/courseWelcome";
import page from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import { isUuid } from "@/lib/server/input";
import { requirePage } from "@/lib/server/page";
import { PreviewError, previewProgramme } from "@/lib/server/preview";
import { moduleHeading, PRACTICAL_MODULE_SUMMARY } from "@/lib/moduleLabel";

export const metadata: Metadata = { title: "Preview course" };
export const dynamic = "force-dynamic";

/**
 * Course preview, the course page (design.md §14, 2026-12-06): the learner's
 * modules and lessons with no progress (nothing is tracked), and a short
 * course's final exam last. Live sessions, discussions, assessments and
 * practical tasks belong to a cohort and are left out.
 */
export default async function PreviewProgrammePage({
  params,
}: {
  params: Promise<{ qualificationId: string }>;
}) {
  const { qualificationId } = await params;
  const { ctx, actor } = await requirePage(`/preview/${qualificationId}`);
  if (!isUuid(qualificationId)) notFound();
  let data;
  try {
    data = await previewProgramme(ctx, actor, qualificationId);
  } catch (e) {
    if (e instanceof PreviewError) notFound();
    throw e;
  }
  const { qualification, outline, firstSectionId, finalExam, hasGuide, bookHref } = data;
  const welcome = await welcomeForCourse(ctx, qualificationId);
  const shortCourse = qualification.kind === "short_course";
  const exit = previewExit(actor, qualificationId);

  return (
    <>
      <div className={page.page}>
        <PageHero
          art="programme"
          crumb={
            <>
              <Link href={exit.href} className={styles.textLink}>
                {exit.label}
              </Link>{" "}
              › {qualification.title}
            </>
          }
          title={
            <>
              {qualification.title}
              <PreviewChip />
            </>
          }
          // Same byline as the learner's course page.
          byline={
            shortCourse
              ? "Work through each lesson, then write the final exam to earn your certificate."
              : "Work through each module, then your assessments and practical tasks."
          }
          actions={
            <>
              {firstSectionId ? (
                <Link
                  className={styles.button}
                  href={`/preview/section/${firstSectionId}`}
                >
                  Start <Icon name="next" />
                </Link>
              ) : null}
              {hasGuide ? (
                <GuideDownload
                  qualificationId={qualificationId}
                  href={`/preview/guide/${qualificationId}`}
                />
              ) : null}
              {bookHref ? <DigitalBook href={bookHref} /> : null}
            </>
          }
        />

        {outline.map((m) => (
          <section
            key={m.id}
            className={page.panel}
            aria-labelledby={`mod-${m.id}`}
          >
            <h2 id={`mod-${m.id}`} className={styles.cardTitle}>
              {moduleHeading(m.code, m.title)}
            </h2>
            <p className={styles.muted}>
              {shortCourse
                ? "Module"
                : m.type === "knowledge"
                  ? "Knowledge module"
                  : "Practical module"}{" "}
              ·{" "}
              {m.type === "practical" && m.sections.length === 0
                ? PRACTICAL_MODULE_SUMMARY
                : `${m.sections.length} ${m.sections.length === 1 ? "section" : "sections"}`}
            </p>
            <ol className={styles.list}>
              {m.sections.map((s, i) => (
                <li key={s.id} className={styles.listItem}>
                  <span>
                    <Icon name="notStarted" />
                  </span>
                  <Link
                    href={`/preview/section/${s.id}`}
                    className={styles.textLink}
                  >
                    {i + 1}. {s.title}
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        ))}

        {finalExam ? (
          <section className={styles.card} aria-labelledby="final-exam-title">
            <h2 id="final-exam-title" className={styles.cardTitle}>
              <Icon name="assessment" /> Final exam
            </h2>
            <p className={styles.muted}>
              {finalExam.questionCount} questions · pass mark{" "}
              {finalExam.passMarkPercent}%
              {finalExam.timeLimitMinutes
                ? ` · ${finalExam.timeLimitMinutes} minutes`
                : ""}
            </p>
            <p className={styles.hint}>
              In preview the exam is open without finishing the lessons, and has
              no time limit.
            </p>
            <p>
              <Link
                href={`/preview/${qualification.id}/exam`}
                className={styles.button}
              >
                Start
              </Link>
            </p>
          </section>
        ) : shortCourse ? (
          <section className={styles.card} aria-labelledby="final-exam-title">
            <h2 id="final-exam-title" className={styles.cardTitle}>
              <Icon name="lock" /> Final exam
            </h2>
            <p className={styles.muted}>
              This course has no published final exam yet.
            </p>
          </section>
        ) : null}
      </div>

      {/* The course's own Fundisa welcome, none without a script (design.md §14, 2026-12-13); starts by itself when the browser allows. */}
      {welcome ? (
        <FundisaOrb
          autoplay
          source={{ kind: "file", src: welcome.src }}
          label={`Listen to a welcome, ${spokenDuration(welcome.durationSeconds)}`}
          transcript={welcome.transcript}
          invite={{
            text: "Tap to hear a welcome",
            storageKey: welcomePlayedKey(qualificationId),
          }}
        />
      ) : null}
    </>
  );
}
