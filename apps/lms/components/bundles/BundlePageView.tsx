import Link from "next/link";
import { plainText } from "@/lib/markdownParse";
import clsx from "clsx";
import { Alert } from "@/components/Alert";
import { Icon } from "@/components/Icon";
import learn from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import course from "@/components/course/course.module.css";
import { bundleCoverPath, bundlePath, courseCount } from "@/lib/bundleOffer";
import { checkoutPath } from "@/lib/checkout";
import { courseCoverPath, coursePath, formatPrice, priceLabel } from "@/lib/courseOffer";
import type { PublicBundle } from "@/lib/server/bundles";
import styles from "./bundles.module.css";

/**
 * Bundle page (/learn/courses/bundles/<id>, was /learn/bundles/<id>; design.md §14, 2026-12-13), laid out like a
 * course page. Left: title, summary and each course on sale in it. Right:
 * the panel with the cover, course count, total (or "Your price" when the
 * viewer already has some courses), accredited price notes, and Buy.
 */
export function BundlePageView({ b, learnCrumb, buyError }: { b: PublicBundle; learnCrumb: boolean; buyError: string | null }) {
  const owned = new Set(b.viewer.owned);
  const ownedTitles = b.sellable.filter((c) => owned.has(c.id)).map((c) => c.title);
  const notes = b.sellable.filter((c) => c.kind === "accredited" && c.priceNote);
  const back = encodeURIComponent(bundlePath(b.id));
  // The Buy button shows the price ("Buy · R53 980"), so the panel doesn't
  // repeat it above (2026-12-16). Signed-out viewers see "Sign in to buy",
  // so they keep the price above it.
  const priceOnButton = b.viewer.signedIn && b.buyable && ownedTitles.length < b.sellable.length;

  return (
    <div className={course.layout}>
      <header className={course.head}>
        {learnCrumb ? (
          <p className={course.crumb}>
            <Link href="/learn/courses">Browse courses</Link> <span aria-hidden="true">›</span>{" "}
            <Link href="/learn/courses/bundles">Bundles</Link> <span aria-hidden="true">›</span> {b.title}
          </p>
        ) : null}
        {!b.listed ? (
          <p className={course.preview} role="status">
            Preview: learners can&apos;t see this bundle until it is published with at least 2 courses on sale.
          </p>
        ) : null}
        <h1 className={course.title}>{b.title}</h1>
        {b.summary ? <p className={course.summary}>{plainText(b.summary)}</p> : null}
      </header>

      <aside className={course.panel} aria-label="Buy" id="buy">
        <div className={learn.cardMedia}>
          {b.cover ? (
            // eslint-disable-next-line @next/next/no-img-element -- one small pre-sized WebP
            <img src={bundleCoverPath(b.id, b.cover.version)} alt={b.cover.alt} width={640} height={360} />
          ) : (
            <span className={learn.cardMediaTile} aria-hidden="true">
              <Icon name="courses" size={48} />
            </span>
          )}
        </div>
        <div className={course.panelBody}>
          <p className={learn.cardMeta}>
            <span className={learn.kindChip}>Bundle</span>
            <span>{courseCount(b.sellable.length)}</span>
          </p>
          {ownedTitles.length > 0 && ownedTitles.length < b.sellable.length ? (
            <div>
              <p className={course.meta}>
                <span className={styles.owned}>{formatPrice(b.totalCents)}</span>
                {priceOnButton ? null : " · Your price"}
              </p>
              {priceOnButton ? null : <p className={styles.total}>{formatPrice(b.viewer.yourCents)}</p>}
              <p className={course.actionNote}>You already have {ownedTitles.join(", ")}.</p>
            </div>
          ) : priceOnButton ? null : (
            <p className={styles.total}>{formatPrice(b.totalCents)}</p>
          )}
          {notes.map((c) => (
            <p key={c.id} className={course.actionNote}>
              {c.title}: {c.priceNote}
            </p>
          ))}
          <BuyAction b={b} back={back} allOwned={ownedTitles.length === b.sellable.length} buyError={buyError} />
        </div>
      </aside>

      <div className={course.body}>
        <section aria-labelledby="in-bundle" className={page.panel}>
          <h2 id="in-bundle" className={course.h2}>
            What&apos;s in this bundle
          </h2>
          <ul className={styles.courses}>
            {b.sellable.map((c) => (
              <li key={c.id} className={styles.course}>
                <div className={styles.thumb}>
                  {c.cover ? (
                    // eslint-disable-next-line @next/next/no-img-element -- small pre-sized WebP
                    <img src={courseCoverPath(c.id, c.cover.version)} alt="" loading="lazy" width={160} height={90} />
                  ) : (
                    <Icon name="courses" size={28} />
                  )}
                </div>
                <div>
                  <p className={styles.courseTitle}>{c.title}</p>
                  <p className={course.meta}>
                    {c.kind === "short_course" ? "Short course" : c.nqfLevel !== null ? `NQF level ${c.nqfLevel}` : "Accredited"}
                    {owned.has(c.id) ? " · You already have this" : ""} ·{" "}
                    <Link href={coursePath(c.id)} className={learn.textLink} aria-label={`Learn more about ${c.title}`}>
                      Learn more
                    </Link>
                  </p>
                </div>
                <p className={clsx(styles.price, owned.has(c.id) && styles.owned)}>{priceLabel(c)}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function BuyAction({ b, back, allOwned, buyError }: { b: PublicBundle; back: string; allOwned: boolean; buyError: string | null }) {
  const error = buyError ? (
    <Alert role="alert" tone="error">
      {buyError}
    </Alert>
  ) : null;
  if (!b.viewer.signedIn) {
    return (
      <div className={course.action}>
        {error}
        <Link href={`/signin?next=${back}`} className={clsx(learn.button, course.wide)}>
          Sign in to buy
        </Link>
        <p className={course.actionNote}>
          New here? <Link href={`/signup?next=${back}`}>Sign up</Link>
        </p>
      </div>
    );
  }
  if (allOwned) {
    return (
      <div className={course.action}>
        {error}
        <p className={clsx(learn.status, learn.statusDone)} role="status">
          <Icon name="done" />
          You already have every course in this bundle.
        </p>
        {b.buyable ? (
          <Link href={checkoutPath("bundle", b.id)} className={learn.actionLink}>
            Buy for others
          </Link>
        ) : null}
      </div>
    );
  }
  if (!b.buyable) return error;
  return (
    <div className={course.action}>
      {error}
      <Link href={checkoutPath("bundle", b.id)} className={clsx(learn.button, course.wide)}>
        Buy · {formatPrice(b.viewer.yourCents)}
      </Link>
      <p className={course.actionNote}>For you or others · secure payment on Paystack</p>
    </div>
  );
}
