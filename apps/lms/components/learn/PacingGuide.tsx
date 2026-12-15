import page from "@/components/page.module.css";
import { formatGroupDate } from "@/lib/intake";
import { pacingPlan, pacingStatus } from "@/lib/pacing";
import styles from "./learn.module.css";

const range = (first: number, last: number) =>
  first > last ? "catch up and review" : first === last ? `lesson ${first}` : `lessons ${first}–${last}`;

/**
 * Weekly pacing guide for a running monthly group (ADR-025, design.md §14
 * 2026-12-15): this week's lessons, whether the learner is on track, and the
 * whole plan folded away.
 */
export function PacingGuide({
  startsOn,
  endsOn,
  today,
  totalLessons,
  lessonsDone,
}: {
  startsOn: string;
  endsOn: string;
  today: string;
  totalLessons: number;
  lessonsDone: number;
}) {
  if (totalLessons === 0) return null;
  const plan = pacingPlan(totalLessons, startsOn, endsOn);
  const status = pacingStatus(plan, today, lessonsDone);
  if (!status) return null;
  return (
    <section className={page.panel} aria-labelledby="pacing-h">
      <h2 id="pacing-h" className={styles.cardTitle}>
        Week {status.week.week} of {status.weeks}
      </h2>
      <p style={{ margin: 0 }}>
        This week: {range(status.week.first, status.week.last)}.{" "}
        {status.onTrack
          ? "You're on track."
          : `You're a little behind: aim to finish up to lesson ${status.expectedByNow} first.`}
      </p>
      <details>
        <summary>The whole plan</summary>
        <ol className={styles.list}>
          {plan.map((w) => (
            <li key={w.week} className={styles.listItem}>
              Week {w.week} ({formatGroupDate(w.from)} – {formatGroupDate(w.to)}): {range(w.first, w.last)}
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
