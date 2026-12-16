import Link from "next/link";
import { plainText } from "@/lib/markdownParse";
import clsx from "clsx";
import { Icon } from "@/components/Icon";
import styles from "@/components/learn/learn.module.css";
import { bundleCoverPath, bundlePath, courseCount } from "@/lib/bundleOffer";
import { formatPrice } from "@/lib/courseOffer";
import type { Bundle } from "@/lib/server/bundles";

/**
 * A bundle on Browse (design.md §14, 2026-12-13): the course-card shape, with
 * a "Bundle · 3 courses" chip and the total. Learn more only: Buy is on the
 * bundle page, as for paid courses.
 */
export function BundleCard({ b }: { b: Bundle }) {
  const titleId = `bundle-${b.id}`;
  const href = bundlePath(b.id);
  return (
    <article className={clsx(styles.card, styles.courseCard)} aria-labelledby={titleId}>
      <Link href={href} className={styles.cardMedia} tabIndex={-1}>
        {b.cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- one small pre-sized WebP
          <img src={bundleCoverPath(b.id, b.cover.version)} alt={b.cover.alt} loading="lazy" decoding="async" width={640} height={360} />
        ) : (
          <span className={styles.cardMediaTile} aria-hidden="true">
            <Icon name="courses" size={40} />
          </span>
        )}
      </Link>
      <div className={styles.cardBody}>
        <h3 id={titleId} className={styles.cardTitle}>
          <Link href={href} className={styles.cardTitleLink}>
            {b.title}
          </Link>
        </h3>
        <p className={styles.cardMeta}>
          <span className={styles.kindChip}>Bundle · {courseCount(b.sellable.length)}</span>
          <span className={styles.priceLabel}>{formatPrice(b.totalCents)}</span>
        </p>
        <div className={styles.cardText}>
          {b.summary ? <p className={styles.summary}>{plainText(b.summary)}</p> : null}
        </div>
      </div>
      <div className={styles.cardActions}>
        <Link href={href} className={styles.actionLink} aria-describedby={titleId}>
          Learn more
        </Link>
      </div>
    </article>
  );
}
