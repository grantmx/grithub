import type { ReactNode } from "react";
import styles from "./page.module.css";
import Image from "next/image";

/**
 * Hero illustrations (public/assets), one per learner area (design.md §14,
 * 2026-12-04). Decorative: empty alt, hidden and never downloaded on phones.
 */
const ART = {
  learn: "/assets/9175118_6461.svg",
  programme: "/assets/11667285_20943517.svg",
  practical: "/assets/11668623_20945227.svg",
  library: "/assets/magnific_online-library-service-smartphone-stand-shelf-with-books-107791-3934_w4QotVI7EI.svg",
  messages: "/assets/group-people-chatting-each-other-using-phone.png",
  profile: "/assets/11669300_20945883.svg",
  help: "/assets/employees-giving-hands-helping-colleagues-walk-upstairs.png"
} as const;

export type HeroArt = keyof typeof ART;

/** 1×1 transparent GIF: what phones load instead of the illustration. */
const BLANK =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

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
      <picture className={styles.heroArt}>
        <source media="(min-width: 650px)" srcSet={ART[art]} />
        <Image 
          blurDataURL={BLANK}
          src={BLANK} alt="" width={240} height={240} placeholder="blur" decoding="async" />
      </picture>
    </header>
  );
}
