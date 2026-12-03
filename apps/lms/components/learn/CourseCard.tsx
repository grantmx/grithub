import { courseInterestAction } from "@/app/(learn)/actions";
import type { CatalogueCourse } from "@/lib/server/catalogue";
import { Icon } from "../Icon";
import ui from "../ui.module.css";
import styles from "./learn.module.css";

/**
 * One course in the Learn page's browse list (design.md §14, 2026-11-14):
 * title, NQF level, short description and "I'm interested" (interest only,
 * never an enrolment). Plain form posts, so it works without JavaScript.
 */
export function CourseCard({
  c,
  headingLevel = 4,
}: {
  c: CatalogueCourse;
  /** 3 on Home's Featured row (under an h2); 4 under Learn's topic headings. */
  headingLevel?: 3 | 4;
}) {
  const titleId = `course-${c.id}`;
  const Heading = headingLevel === 3 ? "h3" : "h4";
  return (
    <article className={styles.card} aria-labelledby={titleId}>
      <Heading id={titleId} className={styles.cardTitle}>
        {c.title}
      </Heading>
      <p className={styles.muted}>NQF level {c.nqfLevel}</p>
      {c.summary ? <p className={styles.summary}>{c.summary}</p> : null}
      <form action={courseInterestAction} className={styles.interest}>
        <input type="hidden" name="qualificationId" value={c.id} />
        {c.interested ? (
          <>
            <p className={`${styles.status} ${styles.statusDone}`}>
              <Icon name="done" />
              Interested
            </p>
            <input type="hidden" name="interested" value="0" />
            <button
              type="submit"
              className={ui.textButton}
              aria-label={`Remove your interest in ${c.title}`}
            >
              Remove
            </button>
          </>
        ) : (
          <>
            <input type="hidden" name="interested" value="1" />
            <button
              type="submit"
              className={styles.secondary}
              aria-describedby={titleId}
            >
              I&apos;m interested
            </button>
          </>
        )}
      </form>
    </article>
  );
}
