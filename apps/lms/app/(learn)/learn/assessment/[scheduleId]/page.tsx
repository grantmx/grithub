import Link from "next/link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { beginAttemptAction } from "@/app/(learn)/assess-actions";
import { Icon } from "@/components/Icon";
import styles from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import { AssessmentError, getStartInfo } from "@/lib/server/assessments";
import { LearningError } from "@/lib/server/learning";
import { identityFor } from "@/lib/server/learnerIdentity";
import { requirePage } from "@/lib/server/page";
import { SubmitButton } from "@/components/SubmitButton";
import { moduleHeading } from "@/lib/moduleLabel";

export const metadata: Metadata = { title: "Assessment" };

// TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
const REASONS: Record<string, string> = {
  not_open: "This assessment hasn't opened yet.",
  closed: "This assessment has closed.",
  needs_unlock:
    "Your assessor opens this paper on the assessment day, after checking your ID.",
  no_attempts_left: "You've used all your attempts for this assessment.",
  awaiting_result:
    "Your last attempt is still being marked. You can try again once your result is out.",
  pool_too_small:
    "This assessment isn't ready yet. Please tell your facilitator.",
  rate_limited: "Too many tries. Please wait a few minutes.",
  // Short-course final exams (ADR-022).
  lessons_incomplete:
    "Finish every lesson in the course to unlock the final exam.",
  cooldown:
    "You've used this round of attempts. More attempts open 7 days after your last one.",
  passed: "You've already passed this exam.",
};

/** Start screen: what it covers, time, attempts; Begin starts the timer. */
export default async function StartPage({
  params,
  searchParams,
}: {
  params: Promise<{ scheduleId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { scheduleId } = await params;
  const { error } = await searchParams;
  const { ctx, actor } = await requirePage(`/learn/assessment/${scheduleId}`);
  let info;
  try {
    info = await getStartInfo(ctx, actor, scheduleId);
  } catch (e) {
    if (e instanceof AssessmentError || e instanceof LearningError) notFound();
    throw e;
  }
  if (info.inProgressAttemptId)
    redirect(`/learn/attempt/${info.inProgressAttemptId}`);
  const message =
    (error && REASONS[error]) || (info.reason && REASONS[info.reason]) || null;
  // Short-course final exam (ADR-022): show the name the certificate will carry.
  const identity =
    info.kind === "final" ? await identityFor(ctx, actor.userId) : null;

  return (
    <div className={page.page}>
      <PageHero
        art="programme"
        crumb={
          <>
            <Link
              href={`/learn/${info.qualificationId}`}
              className={styles.textLink}
            >
              Programme
            </Link>{" "}
            › {info.kind === "final" ? "Final exam" : "Assessments"}
          </>
        }
        title={<>{moduleHeading(info.moduleCode, info.title)}</>}
        // TODO(copy): byline to be supplied by GRIT Hub (design.md §13).
        byline="Read how this assessment works, then press Begin when you're ready."
      />
      <section className={page.panel} aria-labelledby="before-title">
        <h2 id="before-title" className={page.panelTitle}>
          Before you begin
        </h2>
        <ul className={styles.list}>
          <li className={styles.listItem}>
            <Icon name="assessment" />{" "}
            {info.kind === "summative"
              ? "Summative assessment"
              : info.kind === "final"
                ? `Final exam · pass mark ${info.passMarkPercent}%`
                : "Practice (formative) assessment"}{" "}
            · {info.questionCount} questions
          </li>
          <li className={styles.listItem}>
            <Icon name="timer" />
            {info.timeLimitMinutes
              ? `${info.timeLimitMinutes} minutes. The clock starts when you press Begin and keeps running if you leave.`
              : "No time limit."}
          </li>
          <li className={styles.listItem}>
            <Icon name="saved" /> Your answers save as you go. If your
            connection drops, reconnect and carry on, on any device.
          </li>
          <li className={styles.listItem}>
            <Icon name="done" />
            {info.attemptNo
              ? `This is attempt ${info.attemptNo} of ${info.attemptsAllowed}.`
              : `${info.attemptsAllowed} attempt${info.attemptsAllowed === 1 ? "" : "s"} allowed.`}
          </li>
          {info.kind === "final" ? (
            <li className={styles.listItem}>
              <Icon name="tip" /> You&apos;ll see your score when you submit.
              Pass and your certificate is ready straight away
              {identity ? (
                <>
                  : it will read <strong>{identity.fullName}</strong>.{" "}
                  <Link
                    href="/profile#certificates"
                    className={styles.textLink}
                  >
                    Change it
                  </Link>
                </>
              ) : (
                "."
              )}
            </li>
          ) : info.kind === "formative" ? (
            <li className={styles.listItem}>
              <Icon name="tip" /> You&apos;ll see your score and the answers
              when you submit.
            </li>
          ) : (
            <li className={styles.listItem}>
              <Icon name="note" /> Results appear after your assessor&apos;s
              decision has been moderated.
            </li>
          )}
        </ul>
        {message ? (
          <p role="alert" className={styles.alert}>
            {message}
          </p>
        ) : null}
        {info.canBegin ? (
          <form action={beginAttemptAction}>
            <input type="hidden" name="scheduleId" value={scheduleId} />
            <SubmitButton type="submit" className={styles.button}>
              Begin <Icon name="next" />
            </SubmitButton>
          </form>
        ) : null}
      </section>
    </div>
  );
}
