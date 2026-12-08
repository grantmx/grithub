import Link from "next/link";
import type { FinalExamCard as Card } from "@/lib/server/assessments";
import { Icon } from "../Icon";
import styles from "../learn/learn.module.css";

const dateFmt = new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" });

/**
 * A short course's final exam, the last item on the course page
 * (ADR-022; design.md §5 "Final exam card", §14 2026-12-06). Status always
 * has an icon and a word, never colour alone.
 * TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
 */
export function FinalExamCard({ exam }: { exam: Card }) {
  const left = Math.max(0, exam.attemptsAllowed - exam.attemptsUsed);
  const rules = `${exam.questionCount} questions · pass mark ${exam.passMarkPercent}%${exam.timeLimitMinutes ? ` · ${exam.timeLimitMinutes} minutes` : ""}`;
  let icon: "lock" | "assessment" | "done" = "assessment";
  let status: string;
  let action: { href: string; label: string } | null = null;
  switch (exam.state) {
    case "locked":
      icon = "lock";
      status = `Finish all lessons to unlock (${exam.lessons?.done ?? 0} of ${exam.lessons?.total ?? 0} done)`;
      break;
    case "open":
      status = `${rules} · ${left} ${left === 1 ? "attempt" : "attempts"} left`;
      action = { href: `/learn/assessment/${exam.scheduleId}`, label: "Start" };
      break;
    case "in_progress":
      status = "In progress · your answers are saved";
      action = { href: `/learn/assessment/${exam.scheduleId}`, label: "Continue" };
      break;
    case "waiting":
      icon = "lock";
      status = `${exam.attemptsUsed} attempts used. More attempts open on ${exam.opensAt ? dateFmt.format(exam.opensAt) : "a later date"}.`;
      break;
    case "passed":
      icon = "done";
      status = `Passed${exam.bestPercent !== null ? ` ${exam.bestPercent}%` : ""}`;
      action = exam.certificateNumber ? { href: `/certificates/${exam.certificateNumber}`, label: "View certificate" } : null;
      break;
  }
  return (
    <section className={styles.card} aria-labelledby="final-exam-title">
      <h2 id="final-exam-title" className={styles.cardTitle}>
        <span className={exam.state === "passed" ? styles.stateDone : undefined}>
          <Icon name={icon} />
        </span>{" "}
        Final exam
      </h2>
      <p className={styles.muted}>{status}</p>
      {exam.state === "locked" || exam.state === "waiting" ? <p className={styles.muted}>{rules}</p> : null}
      {exam.state === "open" && exam.bestPercent !== null ? (
        <p className={styles.muted}>Your best so far: {exam.bestPercent}%</p>
      ) : null}
      {action ? (
        <p>
          <Link href={action.href} className={exam.state === "passed" ? styles.secondary : styles.button}>
            {action.label}
          </Link>
        </p>
      ) : null}
    </section>
  );
}
