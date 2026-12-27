import type { ReactNode } from "react";
import styles from "./page.module.css";
import Image from "next/image";

/**
 * Hero illustrations (public/assets), one per learner area (design.md §14,
 * 2026-12-04). Decorative: empty alt, hidden on phones. width and height are the
 * file's own, so the space is reserved before it loads: keep them in step.
 */
export const ART = {
  learn: { src: "/assets/online-learning-knowledge-acquisition-with-digital-tools.png", width: 2000, height: 1091 },
  programme: { src: "/assets/11667285_20943517.svg", width: 3710, height: 3710 },
  practical: { src: "/assets/11668623_20945227.svg", width: 2475, height: 1650 },
  library: { src: "/assets/reading-books-encyclopedias-students-studying-learning-public-library-events-free-tutoring-workshops-library-homework-help-concept-bright-vibrant-violet-isolated-illustration.png", width: 2000, height: 1333 },
  messages: { src: "/assets/group-people-chatting-each-other-using-phone.png", width: 2000, height: 1333 },
  profile: { src: "/assets/11669300_20945883.svg", width: 2475, height: 1650 },
  help: { src: "/assets/employees-giving-hands-helping-colleagues-walk-upstairs.png", width: 2000, height: 1142 }
} as const;

export type HeroArt = keyof typeof ART;

/**
 * The white banner at the top of every learner page: optional crumb (back
 * link), the page's h1, a one-line byline, optional actions, and an
 * illustration on the right from 600px up.
 */
export function PageHero({
  title,
  titleId,
  byline,
  crumb,
  actions,
  art,
}: {
  title: ReactNode;
  /** id for the h1, when the page labels a region with it. */
  titleId?: string;
  byline?: ReactNode;
  crumb?: ReactNode;
  actions?: ReactNode;
  art: HeroArt;
}) {
  return (
    <header className={styles.hero}>
      <div className={styles.heroText}>
        {crumb ? <p className={styles.heroCrumb}>{crumb}</p> : null}
        <h1 id={titleId} className={styles.heroTitle}>
          {title}
        </h1>
        {byline ? <p className={styles.heroLead}>{byline}</p> : null}
        {actions ? <div className={styles.heroActions}>{actions}</div> : null}
      </div>
      {/* Lazy (the default), so phones, where CSS hides it, don't download it. */}
      <div className={styles.heroArt}>
        <Image {...ART[art]} alt="" sizes="50vw" />
      </div>
    </header>
  );
}
