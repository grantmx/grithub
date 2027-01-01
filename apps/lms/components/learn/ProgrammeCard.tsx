import Link from "next/link";
import type { ProgrammeSummary } from "@/lib/server/learning";
import { formatGroupDate } from "@/lib/intake";
import { Icon } from "../Icon";
import { DigitalBook } from "./DigitalBook";
import { GuideDownload } from "./GuideDownload";
import styles from "./learn.module.css";
import clsx from "clsx";

const STATUS: Record<ProgrammeSummary["status"], string> = {
  not_started: "Not started",
  in_progress: "In progress",
  learning_complete: "Learning complete",
};

/** One card per programme (Home and Learn): status, progress and Continue. */
export function ProgrammeCard({
  p,
  headingLevel = 2,
}: {
  p: ProgrammeSummary;
  /** 3 when the cards sit under a "Your programmes" heading (Learn page). */
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  const pct = p.totalSections
    ? Math.round((p.completedSections / p.totalSections) * 100)
    : 0;
  const continueHref = p.continueTo
    ? `/learn/section/${p.continueTo.sectionId}${p.continueTo.resume ? "?resume=1" : ""}`
    : `/learn/${p.qualificationId}`;
  // A closed group that did not complete has no access to the guide (learnerGuideUrl).
  const guideVisible = p.hasGuide && p.access.phase !== "closed";
  const bookHref = p.access.phase !== "closed" ? p.bookHref : null;
  return (
    <article className={styles.card} aria-labelledby={`prog-${p.enrolmentId}`}>
      <Heading id={`prog-${p.enrolmentId}`} className={styles.cardTitle}>
        <Link href={`/learn/${p.qualificationId}`} className={styles.textLink}>
          {p.qualificationTitle}
        </Link>
      </Heading>
      <p className={styles.muted}>{p.cohortName}</p>
      {/* Monthly groups (ADR-025, design.md §14 2026-12-15). */}
      {p.access.phase === "waiting" ? (
        <p className={styles.status}>Starts {formatGroupDate(p.access.startsOn)}</p>
      ) : p.access.phase === "closed" ? (
        <p className={styles.status}>
          Closed on {formatGroupDate(p.access.endsOn!)}: ask us to move you to a later group.{" "}
          <Link href="/messages/help/new" className={styles.textLink}>
            Ask for help
          </Link>
        </p>
      ) : null}
      <p
        className={clsx(styles.status, p.status === "learning_complete" && styles.statusDone)}
      >
        <Icon
          name={
            p.status === "learning_complete"
              ? "done"
              : p.status === "in_progress"
                ? "inProgress"
                : "notStarted"
          }
        />
        {STATUS[p.status]}
      </p>
      <div
        className={styles.progress}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={p.totalSections}
        aria-valuenow={p.completedSections}
        aria-label={`${p.completedSections} of ${p.totalSections} sections complete`}
      >
        <div className={styles.progressFill} style={{ width: `${pct}%` }} />
      </div>
      <p className={styles.muted}>
        {p.completedSections} of {p.totalSections} sections ·{" "}
        {p.modulesLearningComplete} of {p.modulesTotal} modules learning
        complete
        {p.modulesCompetent > 0
          ? ` · ${p.modulesCompetent} assessed competent`
          : ""}
      </p>
      {p.continueTo || guideVisible || bookHref ? (
        <div className={styles.cardButtons}>
          {p.continueTo ? (
            <Link className={styles.button} href={continueHref}>
              {p.access.phase === "waiting" ? "Open the first lesson" : p.status === "not_started" ? "Start" : "Continue"}
              <Icon name="next" />
            </Link>
          ) : null}
          {guideVisible ? <GuideDownload qualificationId={p.qualificationId} /> : null}
          {bookHref ? <DigitalBook href={bookHref} /> : null}
        </div>
      ) : null}
    </article>
  );
}
