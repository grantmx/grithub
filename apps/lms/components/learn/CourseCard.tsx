import Link from "next/link";
import { plainText } from "@/lib/markdownParse";
import { courseInterestAction } from "@/app/(learn)/actions";
import { enrolAction } from "@/app/(learn)/enrol-actions";
import {
  courseCoverPath,
  courseOffer,
  coursePath,
  formatPrice,
  priceLabel,
} from "@/lib/courseOffer";
import type { CatalogueCourse } from "@/lib/server/catalogue";
import { purchasesOn } from "@/lib/server/orders";
import { Icon } from "../Icon";
import styles from "./learn.module.css";
import { NqfChip } from "./NqfChip";
import { SubmitButton } from "@/components/SubmitButton";
import clsx from "clsx";

/**
 * One course card on Learn and Home's Featured row (design.md §14,
 * 2026-11-14 and 2026-12-06), MUI Card + CardMedia style: a 16:9 media area
 * (cover image, or the red-tint tile with an icon), title, short-course chip
 * with Free/price (accredited: NQF level, no price), summary, then blue text-link actions.
 * The media area and the title link to the course page, like Learn more (2026-12-13):
 *
 * - free short course: Enrol · Learn more
 * - paid short course: I'm interested · Learn more, "Enrolment opens soon";
 *   while purchases are on, just Learn more (Buy is on the course page only,
 *   design.md §14, 2026-12-13)
 * - accredited: I'm interested (or ✓ Interested · Remove) · Learn more
 *
 * Signed out (public Browse, design.md §14, 2026-12-15): Enrol goes to
 * sign-up and I'm interested to sign-in, each returning to the course page.
 *
 * Plain links and form posts, so it works without JavaScript.
 */
export function CourseCard({
  c,
  headingLevel = 4,
  idScope,
  signedIn = true,
}: {
  c: CatalogueCourse;
  /** 3 on Home's Featured row (under an h2); 4 under Learn's topic headings. */
  headingLevel?: 3 | 4;
  /**
   * Keeps element ids unique when the same course is shown more than once on
   * a page (a course with several topics is under each; design.md §14, 2026-12-06).
   */
  idScope?: string;
  /** False on public Browse for signed-out visitors: actions become links. */
  signedIn?: boolean;
}) {
  const titleId = idScope ? `course-${idScope}-${c.id}` : `course-${c.id}`;
  const Heading = headingLevel === 3 ? "h3" : "h4";
  const offer = courseOffer(c);
  const href = coursePath(c.id);
  // A paid short course is bought on its course page: the card only points there.
  const buyOnPage = offer === "closed" && purchasesOn();

  return (
    <article
      className={clsx(styles.card, styles.courseCard)}
      aria-labelledby={titleId}
    >
      {/* The image opens the course page too; out of the tab order, since
          "Learn more" is the same link for keyboard users. */}
      <Link href={href} className={styles.cardMedia} tabIndex={-1}>
        {c.cover ? (
          // Plain <img>: the cover route serves one small, pre-sized WebP
          // (low-data rules, design.md §11), so next/image adds nothing.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={courseCoverPath(c.id, c.cover.version)}
            alt={c.cover.alt}
            loading="lazy"
            decoding="async"
            width={640}
            height={360}
          />
        ) : (
          <span className={styles.cardMediaTile} aria-hidden="true">
            <Icon name="courses" size={40} />
          </span>
        )}
      </Link>

      <div className={styles.cardBody}>
        
        <p className={styles.cardMeta}>
          {c.kind === "short_course" ? (
            <>
              <span className={styles.kindChip}>
                Short course
              </span>
              <span className={styles.priceLabel}>
                {formatPrice(c.priceCents)}
              </span>
            </>
          ) : (
            // Accredited programmes: NQF level, and the price once an admin
            // sets one; "From R…" when it can vary (design.md §14, 2026-12-13).
            <>
              {c.nqfLevel !== null ? (
                <NqfChip level={c.nqfLevel} />
              ) : null}
              {priceLabel(c) ? (
                <span className={styles.priceLabel}>{priceLabel(c)}</span>
              ) : null}
            </>
          )}
        </p>

        <Heading id={titleId} className={styles.cardTitle}>
          <Link href={href} className={styles.cardTitleLink}>
            {c.title}
          </Link>
        </Heading>
        {/* Always rendered: one row of the card's subgrid, so the actions
            line up across cards even when a summary is missing. */}
        <div className={styles.cardText}>
          {c.summary ? <p className={styles.summary}>{plainText(c.summary)}</p> : null}
          {offer === "closed" && !buyOnPage ? (
            <p className={styles.hint}>Enrolment opens soon</p>
          ) : null}
        </div>
      </div>

      <div className={styles.cardActions}>
        {!signedIn ? (
          buyOnPage ? null : (
            <Link
              href={`${offer === "enrol" ? "/signup" : "/signin"}?next=${encodeURIComponent(href)}`}
              className={styles.actionLink}
              aria-describedby={titleId}
            >
              {offer === "enrol" ? "Enrol" : "I’m interested"}
            </Link>
          )
        ) : offer === "enrol" ? (
          // One tap: enrols on the course's open cohort (ADR-022), then opens it.
          <form action={enrolAction} className={styles.cardActionForm}>
            <input type="hidden" name="qualificationId" value={c.id} />
            <SubmitButton
              type="submit"
              className={styles.actionLink}
              aria-describedby={titleId}
            >
              Enrol
            </SubmitButton>
          </form>
        ) : buyOnPage ? null : (
          <InterestControl c={c} titleId={titleId} />
        )}
        <Link href={href} className={styles.actionLink} aria-describedby={titleId}>
          Learn more
        </Link>
      </div>
    </article>
  );
}

/** I'm interested, or ✓ Interested · Remove (interest only, never an enrolment). */
function InterestControl({
  c,
  titleId,
}: {
  c: CatalogueCourse;
  titleId: string;
}) {
  return (
    <form action={courseInterestAction} className={styles.cardActionForm}>
      <input type="hidden" name="qualificationId" value={c.id} />
      {c.interested ? (
        <>
          <span className={clsx(styles.status, styles.statusDone)}>
            <Icon name="done" />
            Interested
          </span>
          <input type="hidden" name="interested" value="0" />
          <SubmitButton
            type="submit"
            className={styles.actionLink}
            aria-label={`Remove your interest in ${c.title}`}
          >
            Remove
          </SubmitButton>
        </>
      ) : (
        <>
          <input type="hidden" name="interested" value="1" />
          <SubmitButton
            type="submit"
            className={styles.actionLink}
            aria-describedby={titleId}
          >
            I&apos;m interested
          </SubmitButton>
        </>
      )}
    </form>
  );
}
