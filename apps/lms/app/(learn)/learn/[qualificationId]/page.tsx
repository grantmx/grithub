import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GroupNotice } from "@/components/learn/GroupNotice";
import { DeferDialog } from "@/components/learn/DeferDialog";
import { PacingGuide } from "@/components/learn/PacingGuide";
import { sastToday } from "@/lib/intake";
import { deferralOptions } from "@/lib/server/monthlyGroups";
import { AssessmentsBlock } from "@/components/assess/AssessmentsBlock";
import { FinalExamCard } from "@/components/assess/FinalExamCard";
import { LiveSessionsBlock } from "@/components/comms/learner/LiveSessionsBlock";
import { PracticalBlock } from "@/components/practical/PracticalBlock";
import { Icon } from "@/components/Icon";
import { DigitalBook } from "@/components/learn/DigitalBook";
import { GuideDownload } from "@/components/learn/GuideDownload";
import { FundisaOrb } from "@/components/learn/FundisaOrb";
import styles from "@/components/learn/learn.module.css";
import { spokenDuration } from "@/lib/fundisa";
import { welcomePlayedKey } from "@/lib/courseWelcome";
import { welcomeForCourse } from "@/lib/server/courseWelcome";
import page from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import { getFinalExam, listAssessments } from "@/lib/server/assessments";
import { learnerBoardSummaries } from "@/lib/server/discussions";
import { learnerSessions } from "@/lib/server/liveSessions";
import { LearningError, getProgramme } from "@/lib/server/learning";
import { listPracticalTasks } from "@/lib/server/practical";
import { requirePage } from "@/lib/server/page";
import { moduleHeading, PRACTICAL_MODULE_SUMMARY } from "@/lib/moduleLabel";

export const metadata: Metadata = { title: "Programme" };

const STATE_TEXT = {
  complete: "Complete",
  in_progress: "In progress",
  not_started: "Not started",
} as const;

/** Programme page (L5/L6): modules with sections, checkmarks and progress. */
export default async function ProgrammePage({
  params,
}: {
  params: Promise<{ qualificationId: string }>;
}) {
  const { qualificationId } = await params;
  const { ctx, actor } = await requirePage(`/learn/${qualificationId}`);
  let data;
  try {
    data = await getProgramme(ctx, actor, qualificationId);
  } catch (e) {
    if (e instanceof LearningError) notFound();
    throw e;
  }
  const { qualification, outline, continueTo, access, hasGuide } = data;
  const shortCourse = qualification.kind === "short_course";
  // Monthly groups (ADR-025): a closed group shows results only if completed;
  // before the start only the first lesson opens.
  const lockedOut = access.phase === "closed" && !access.completed;
  const lessonsLocked = access.phase === "closed";
  const guideVisible = hasGuide && !lockedOut;
  const bookHref = lockedOut ? null : data.bookHref;
  const firstId = outline.find((m) => m.sections.length > 0)?.sections[0]?.id;
  const opens = (sectionId: string) => !lessonsLocked && (access.phase !== "waiting" || sectionId === firstId);
  const finalExam = shortCourse && !lockedOut
    ? await getFinalExam(ctx, actor, qualificationId)
    : null;
  const assessments = lockedOut ? [] : await listAssessments(ctx, actor, qualificationId);
  const practicalTasks = lockedOut ? [] : await listPracticalTasks(ctx, actor, qualificationId);
  // "Start in a later month": open until 14 days after the start (ADR-025).
  const deferral = access.phase === "waiting" || access.phase === "open" ? await deferralOptions(ctx, actor, qualificationId) : null;
  const [boards, sessions, welcome] = await Promise.all([
    learnerBoardSummaries(ctx, actor, qualificationId),
    learnerSessions(ctx, actor, qualificationId),
    welcomeForCourse(ctx, qualificationId),
  ]);

  return (
    <>
      <div className={page.page}>
        <PageHero
          art="programme"
          crumb={
            <>
              <Link href="/learn" className={styles.textLink}>
                Learn
              </Link>{" "}
              › {qualification.title}
            </>
          }
          title={qualification.title}
          // TODO(copy): byline to be supplied by GRIT Hub (design.md §13).
          byline={
            shortCourse
              ? "Work through each lesson, then write the final exam to earn your certificate."
              : "Work through each module, then your assessments and practical tasks."
          }
          actions={
            continueTo || guideVisible || bookHref ? (
              <>
                {continueTo ? (
                  <Link
                    className={styles.button}
                    href={`/learn/section/${continueTo.sectionId}${continueTo.resume ? "?resume=1" : ""}`}
                  >
                    {access.phase === "waiting" ? "Open the first lesson" : "Continue"} <Icon name="next" />
                  </Link>
                ) : null}
                {guideVisible ? <GuideDownload qualificationId={qualificationId} /> : null}
                {bookHref ? <DigitalBook href={bookHref} /> : null}
              </>
            ) : null
          }
        />

        <GroupNotice access={access} />
        {deferral ? <DeferDialog qualificationId={qualificationId} closesOn={deferral.closesOn} groups={deferral.groups} /> : null}
        {access.phase === "open" && access.endsOn && !access.completed ? (
          <PacingGuide
            startsOn={access.startsOn}
            endsOn={access.endsOn}
            today={sastToday(ctx.now())}
            totalLessons={outline.reduce((n, m) => n + m.sections.length, 0)}
            lessonsDone={outline.reduce((n, m) => n + m.completed, 0)}
          />
        ) : null}
        <AssessmentsBlock items={assessments} />
        <PracticalBlock items={practicalTasks} />
        <LiveSessionsBlock sessions={sessions} />

        {outline.map((m) => {
          const pct = m.sections.length
            ? Math.round((m.completed / m.sections.length) * 100)
            : 0;
          return (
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
                  : `${m.completed} of ${m.sections.length} sections`}
                {m.sections.length > 0 && m.completed === m.sections.length
                  ? " · Learning complete"
                  : ""}
              </p>
              <div
                className={styles.progress}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={m.sections.length}
                aria-valuenow={m.completed}
                aria-label={`${m.completed} of ${m.sections.length} sections complete`}
              >
                <div
                  className={styles.progressFill}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <ol className={styles.list}>
                {m.sections.map((s, i) => (
                  <li key={s.id} className={styles.listItem}>
                    <span
                      className={
                        s.state === "complete" ? styles.stateDone : undefined
                      }
                    >
                      <Icon
                        name={
                          s.state === "complete"
                            ? "done"
                            : s.state === "in_progress"
                              ? "inProgress"
                              : "notStarted"
                        }
                      />
                    </span>
                    {opens(s.id) ? (
                      <Link
                        href={`/learn/section/${s.id}`}
                        className={styles.textLink}
                      >
                        {i + 1}. {s.title}
                      </Link>
                    ) : (
                      <span className={styles.muted}>
                        {i + 1}. {s.title}{" "}
                        <span className={styles.srOnly}>(locked)</span>
                        <Icon name="lock" />
                      </span>
                    )}
                    <span className={styles.srOnly}>
                      ({STATE_TEXT[s.state]})
                    </span>
                  </li>
                ))}
              </ol>
              <Link href={`/learn/discuss/${m.id}`} className={styles.textLink}>
                <Icon name="messages" /> Discussion · {boards.get(m.id) ?? 0}{" "}
                {(boards.get(m.id) ?? 0) === 1 ? "thread" : "threads"}{" "}
                <span aria-hidden="true">›</span>
              </Link>
            </section>
          );
        })}

        {/* Short courses: the final exam is the last item (design.md §14, 2026-12-06). */}
        {finalExam ? <FinalExamCard exam={finalExam} /> : null}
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
