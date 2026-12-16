import Link from "next/link";
import { plainText } from "@/lib/markdownParse";
import { courseInterestAction } from "@/app/(learn)/actions";
import { enrolAction } from "@/app/(learn)/enrol-actions";
import { Alert } from "@/components/Alert";
import { bundlePath, courseCount } from "@/lib/bundleOffer";
import { checkoutPath } from "@/lib/checkout";
import { assessmentText, courseFacts } from "@/lib/courseFacts";
import { courseCoverPath, courseOffer, coursePath, formatPrice, isFree } from "@/lib/courseOffer";
import { nextStartText } from "@/lib/intake";
import { Markdown } from "@/lib/markdown";
import type { PublicCourse } from "@/lib/server/coursePublic";
import { Icon } from "../Icon";
import learn from "../learn/learn.module.css";
import { NqfChip } from "../learn/NqfChip";
import page from "../page.module.css";
import styles from "./course.module.css";
import { SubmitButton } from "@/components/SubmitButton";
import clsx from "clsx";

/**
 * Course page (L30; design.md §14, 2026-12-06). Two columns on laptops:
 * left = title, overview, outline, assessment; right = the sticky enrol
 * panel (image, facts, action, syllabus). Phones: the panel sits under the
 * title, then the rest (no sticky bar). Plain links and form posts only.
 */
export function CoursePageView({
  c,
  syllabus,
  learnCrumb,
  buyError = null,
  nextStart = null,
}: {
  c: PublicCourse;
  /** Monthly groups (ADR-025): the next start with room, shown with Buy. */
  nextStart?: { startsOn: string; fullStartsOn: string | null } | null;
  /** Why Buy didn't go ahead (?buy=<code>, BUY_MESSAGES). */
  buyError?: string | null;
  /** Syllabus link and size, e.g. { href, label: "PDF, 84 KB" }. */
  syllabus: { href: string; label: string } | null;
  /** Signed-in viewers get "Learn ›" (Learn needs an account). */
  learnCrumb: boolean;
}) {
  const facts = courseFacts({
    kind: c.kind,
    nqfLevel: c.nqfLevel,
    priceCents: c.priceCents,
    priceNote: c.priceNote,
    totalMinutes: c.totalMinutes,
    moduleCount: c.modules.length,
    hasFinalExam: c.finalExam !== null,
  });
  const assessment = assessmentText(c.finalExam);
  const lessonCount = c.modules.reduce((n, m) => n + m.lessons.length, 0);
  const taskCount = c.modules.reduce((n, m) => n + m.practicalTasks, 0);
  // The Buy button shows the price ("Buy · R1 200"), so the facts drop their
  // Price row when it's there (2026-12-16); the accredited price note moves
  // under the button. Signed-out viewers ("Sign in to buy") keep the row.
  const priceOnButton = priceShownOnButton(c);

  return (
    <div className={styles.layout}>
      <header className={styles.head}>
        {learnCrumb ? (
          <p className={styles.crumb}>
            <Link href="/learn">Learn</Link> <span aria-hidden="true">›</span> {c.title}
          </p>
        ) : null}
        {!c.listed ? (
          <p className={styles.preview} role="status">
            Preview: learners can&apos;t see this course until it is published.
          </p>
        ) : null}
        <h1 className={styles.title}>{c.title}</h1>
        {c.subtitle ? <p className={styles.subtitle}>{c.subtitle}</p> : null}
        {c.summary ? <p className={styles.summary}>{plainText(c.summary)}</p> : null}
      </header>

      <aside className={styles.panel} aria-label="Enrol" id="enrol">
        <div className={learn.cardMedia}>
          {c.cover ? (
            // eslint-disable-next-line @next/next/no-img-element -- one small pre-sized WebP
            <img src={courseCoverPath(c.id, c.cover.version)} alt={c.cover.alt} width={640} height={360} />
          ) : (
            <span className={learn.cardMediaTile} aria-hidden="true">
              <Icon name="courses" size={48} />
            </span>
          )}
        </div>
        <div className={styles.panelBody}>
          {c.kind === "short_course" ? (
            <p className={learn.cardMeta}>
              <span className={learn.kindChip}>Short course</span>
            </p>
          ) : c.nqfLevel !== null ? (
            <p className={learn.cardMeta}>
              <NqfChip level={c.nqfLevel} />
            </p>
          ) : null}
          <dl className={styles.facts}>
            {/* The level is the chip above; the syllabus keeps it as a fact. */}
            {facts.filter((f) => f.key !== "level" && !(priceOnButton && f.key === "price")).map((f) => (
              <div key={f.key} className={styles.fact}>
                <dt>{f.label}</dt>
                <dd>
                  {f.key === "questions" ? <QuestionsValue value={f.value} /> : f.value}
                  {f.note ? (
                    <>
                      <br />
                      <span className={styles.meta}>{f.note}</span>
                    </>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
          <EnrolAction c={c} buyError={buyError} nextStart={nextStart} />
          {c.alsoIn.map((b) => (
            <p key={b.id} className={styles.actionNote}>
              <Link href={bundlePath(b.id)} className={learn.textLink}>
                Also in the {b.title} bundle ({courseCount(b.courses)}, {formatPrice(b.totalCents)}){" "}
                <span aria-hidden="true">›</span>
              </Link>
            </p>
          ))}
          {syllabus ? (
            <Link prefetch={false} href={syllabus.href} className={styles.download} download>
              <Icon name="download" />
              <span>
                Download syllabus <span className={styles.meta}>({syllabus.label})</span>
              </span>
            </Link>
          ) : null}
        </div>
      </aside>

      <div className={styles.body}>
        {c.overview ? (
          <section aria-labelledby="about" className={page.panel}>
            <h2 id="about" className={styles.h2}>
              About this course
            </h2>
            <div className={styles.overview}>
              <Markdown source={c.overview} />
            </div>
          </section>
        ) : null}

        {c.modules.length > 0 ? (
          <section aria-labelledby="outline" className={page.panel}>
            <h2 id="outline" className={styles.h2}>
              Course outline
            </h2>
            <p className={learn.muted}>
              {c.modules.length} {c.modules.length === 1 ? "module" : "modules"} · {lessonCount}{" "}
              {lessonCount === 1 ? "lesson" : "lessons"}
              {taskCount > 0 ? ` · ${tasks(taskCount)}` : ""}
              {c.totalMinutes > 0 ? ` · ${minutes(c.totalMinutes)}` : ""}
            </p>
            <ol className={styles.modules}>
              {c.modules.map((m) =>
                // Practical modules show their task count and don't open (design.md §14, 2026-12-15).
                m.kind === "practical" && m.lessons.length === 0 ? (
                  <li key={m.number} className={styles.examRow}>
                    <Icon name="practical" />
                    <span className={styles.moduleTitle}>
                      Module {m.number}: {m.title}
                    </span>
                    <span className={styles.meta}>{tasks(m.practicalTasks)}</span>
                  </li>
                ) : (
                <li key={m.number}>
                  <details className={styles.module}>
                    <summary>
                      <Icon name="expand" />
                      <span className={styles.moduleTitle}>
                        Module {m.number}: {m.title}
                      </span>
                      <span className={styles.meta}>
                        {m.lessons.length} {m.lessons.length === 1 ? "lesson" : "lessons"}
                        {m.minutes > 0 ? ` · ${minutes(m.minutes)}` : ""}
                      </span>
                    </summary>
                    <ol className={styles.lessons}>
                      {m.lessons.map((l, i) => (
                        <li key={`${m.number}-${i}`}>
                          <span>{l.title}</span>
                          {l.minutes ? <span className={styles.meta}>{l.minutes} min</span> : null}
                        </li>
                      ))}
                    </ol>
                  </details>
                </li>
                ),
              )}
              {c.finalExam ? (
                <li className={styles.examRow}>
                  <Icon name="assessment" />
                  <span className={styles.moduleTitle}>Final exam</span>
                  <span className={styles.meta}>{c.finalExam.passMarkPercent}% to pass</span>
                </li>
              ) : null}
            </ol>
          </section>
        ) : null}

        {assessment ? (
          <section aria-labelledby="assessment" className={page.panel}>
            <h2 id="assessment" className={styles.h2}>
              Assessment &amp; certification
            </h2>
            <p className={styles.reading}>{assessment}</p>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function tasks(n: number): string {
  return `${n} practical ${n === 1 ? "task" : "tasks"}`;
}

function minutes(total: number): string {
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** "workforce@… · +27 …" with the email as a mailto link. */
function QuestionsValue({ value }: { value: string }) {
  const [email, phone] = value.split(" · ");
  return (
    <>
      <Link href={`mailto:${email}`}>{email}</Link>
      {phone ? (
        <>
          <br />
          <Link href={`tel:${phone!.replace(/[^\d+]/g, "")}`}>{phone}</Link>
        </>
      ) : null}
    </>
  );
}

/** Whether EnrolAction shows a "Buy · <price>" button or link for this viewer. */
function priceShownOnButton(c: PublicCourse): boolean {
  return (
    c.buyable &&
    c.viewer.signedIn &&
    !c.viewer.enrolled &&
    !c.viewer.paidSeat &&
    courseOffer(c) !== "enrol"
  );
}

/** The panel's primary action by course and viewer (design.md §14, 2026-12-06 and 2026-12-13). */
function EnrolAction({
  c,
  buyError,
  nextStart,
}: {
  c: PublicCourse;
  buyError: string | null;
  nextStart: { startsOn: string; fullStartsOn: string | null } | null;
}) {
  const back = encodeURIComponent(coursePath(c.id));
  // Phase 3: someone who has the course can still buy places for others.
  const forOthers = c.buyable ? (
    <Link href={checkoutPath("course", c.id)} className={learn.actionLink}>
      Buy for others
    </Link>
  ) : null;
  if (c.viewer.enrolled) {
    return (
      <div className={styles.action}>
        <Link href={`/learn/${c.id}`} className={clsx(learn.button, styles.wide)}>
          Go to course
        </Link>
        {forOthers}
      </div>
    );
  }
  if (c.viewer.paidSeat) {
    return (
      <div className={styles.action}>
        <p className={clsx(learn.status, learn.statusDone)} role="status">
          <Icon name="done" />
          Paid — we&apos;ll be in touch to complete your registration.
        </p>
        {forOthers}
      </div>
    );
  }
  const offer = courseOffer(c);
  if (offer === "enrol") {
    return c.viewer.signedIn ? (
      <form action={enrolAction} className={styles.action}>
        <input type="hidden" name="qualificationId" value={c.id} />
        <SubmitButton type="submit" className={clsx(learn.button, styles.wide)}>
          Enrol
        </SubmitButton>
        <p className={styles.actionNote}>{isFree(c) ? "Free · start right away" : null}</p>
      </form>
    ) : (
      <div className={styles.action}>
        <Link href={`/signup?next=${back}`} className={clsx(learn.button, styles.wide)}>
          Sign up to enrol
        </Link>
        <p className={styles.actionNote}>
          Free · Already have an account? <Link href={`/signin?next=${back}`}>Sign in</Link>
        </p>
      </div>
    );
  }
  const error = buyError ? (
    <Alert role="alert" tone="error">
      {buyError}
    </Alert>
  ) : null;
  const buyLabel = `Buy · ${formatPrice(c.priceCents)}`;
  // The Price fact's note, shown here when the button carries the price.
  const priceNote =
    c.kind === "accredited" && c.priceNote && priceShownOnButton(c) ? (
      <p className={styles.actionNote}>{c.priceNote}</p>
    ) : null;

  // Paid short course, or any paid course with monthly groups (ADR-025):
  // Buy first, then a smaller I'm interested.
  if (c.buyable && (c.kind === "short_course" || nextStart)) {
    return (
      <div className={styles.action}>
        {error}
        {nextStart ? <p className={styles.actionNote}>{nextStartText(nextStart)}</p> : null}
        {c.viewer.signedIn ? (
          <Link href={checkoutPath("course", c.id)} className={clsx(learn.button, styles.wide)}>
            {buyLabel}
          </Link>
        ) : (
          <Link href={`/signin?next=${back}`} className={clsx(learn.button, styles.wide)}>
            Sign in to buy
          </Link>
        )}
        {priceNote}
        <p className={styles.actionNote}>
          {c.viewer.signedIn ? (
            "For you or others · secure payment on Paystack"
          ) : (
            <>
              New here? <Link href={`/signup?next=${back}`}>Sign up</Link>
            </>
          )}
        </p>
        <Interest c={c} back={back} small />
      </div>
    );
  }

  // Accredited programmes (and paid short courses while purchases are off):
  // I'm interested first; a priced programme then offers a smaller Buy (a paid seat).
  return (
    <div className={styles.action}>
      {error}
      {offer === "closed" && !c.buyable ? <p className={styles.actionNote}>Enrolment opens soon</p> : null}
      <Interest c={c} back={back} small={false} />
      <p className={styles.actionNote}>We&apos;ll be in touch when the next intake opens.</p>
      {c.buyable ? (
        c.viewer.signedIn ? (
          <div>
            <Link href={checkoutPath("course", c.id)} className={learn.actionLink}>
              {buyLabel}
            </Link>
            {priceNote}
            <p className={styles.actionNote}>Pay now for a seat, for you or others; we&apos;ll complete registration with each person.</p>
          </div>
        ) : (
          <Link href={`/signin?next=${back}`} className={learn.actionLink}>
            Sign in to buy
          </Link>
        )
      ) : null}
    </div>
  );
}

/** I'm interested, or ✓ Interested · Remove (interest only, never an enrolment). */
function Interest({ c, back, small }: { c: PublicCourse; back: string; small: boolean }) {
  if (!c.viewer.signedIn) {
    return small ? null : (
      <Link href={`/signin?next=${back}`} className={clsx(learn.secondary, styles.wide)}>
        Sign in to register interest
      </Link>
    );
  }
  if (c.viewer.interested) {
    return (
      <form action={courseInterestAction} className={styles.interested}>
        <input type="hidden" name="qualificationId" value={c.id} />
        <input type="hidden" name="interested" value="0" />
        <span className={clsx(learn.status, learn.statusDone)}>
          <Icon name="done" />
          Interested
        </span>
        <SubmitButton type="submit" className={learn.actionLink} aria-label={`Remove your interest in ${c.title}`}>
          Remove
        </SubmitButton>
      </form>
    );
  }
  return (
    <form action={courseInterestAction}>
      <input type="hidden" name="qualificationId" value={c.id} />
      <input type="hidden" name="interested" value="1" />
      <SubmitButton type="submit" className={small ? learn.actionLink : clsx(learn.secondary, styles.wide)}>
        I&apos;m interested
      </SubmitButton>
    </form>
  );
}
