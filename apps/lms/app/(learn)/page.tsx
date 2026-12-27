import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { courseInterestAction } from "@/app/(learn)/actions";
import { Icon } from "@/components/Icon";
import type { IconName } from "@/components/icons.generated";
import { CourseSearch } from "@/components/home/CourseSearch";
import home from "@/components/home/home.module.css";
import page from "@/components/page.module.css";
import { CourseCard } from "@/components/learn/CourseCard";
import styles from "@/components/learn/learn.module.css";
import ui from "@/components/ui.module.css";
import { listAssessments } from "@/lib/server/assessments";
import {
  catalogueTopics,
  interestedCourses,
  listCatalogue,
  newestCourses,
} from "@/lib/server/catalogue";
import {
  comingUp,
  firstName,
  listProgrammes,
  type ProgrammeSummary,
} from "@/lib/server/learning";
import { nextSessions } from "@/lib/server/liveSessions";
import { requirePage } from "@/lib/server/page";
import { PlacesWaiting, claimProblem } from "@/components/orders/PlacesWaiting";
import { listWaitingPlaces } from "@/lib/server/claims";
import hero from "public/assets/group-students-watching-online-webinar.png";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";
import { moduleName } from "@/lib/moduleLabel";
import clsx from "clsx";

const dateFmt = new Intl.DateTimeFormat("en-ZA", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

const sessionFmt = new Intl.DateTimeFormat("en-ZA", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Africa/Johannesburg",
});

function greeting(now: Date): string {
  const h = Number(
    new Intl.DateTimeFormat("en-ZA", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "Africa/Johannesburg",
    }).format(now),
  );
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

const TABS = [
  { id: "in-progress", label: "In progress" },
  { id: "interested", label: "Interested" },
  { id: "results", label: "Results" },
  { id: "coming-up", label: "Coming up" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const FEATURED_COUNT = 3;

const STATUS: Record<ProgrammeSummary["status"], string> = {
  not_started: "Not started",
  in_progress: "In progress",
  learning_complete: "Learning complete",
};

/** One Skillshop-style row: tile, title, details, action on the right. */
function Row({
  icon,
  title,
  meta,
  action,
}: {
  icon: IconName;
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <li className={home.row}>
      <span className={home.tile} aria-hidden="true">
        <Icon name={icon} size={28} />
      </span>
      <div className={home.rowBody}>
        <h3 className={home.rowTitle}>{title}</h3>
        {meta}
      </div>
      {action ? <div className={home.rowAction}>{action}</div> : null}
    </li>
  );
}

/**
 * Home / Dashboard (design.md §14, 2026-12-03), top to bottom: hero (greeting
 * and the GRIT Hub mark), course search that opens Learn, a tabbed panel (In
 * progress · Interested · Results · Coming up) and the 4 newest courses. Tabs
 * are links (?tab=), so everything works without JavaScript; results are only
 * loaded when their tab is open.
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; claim?: string }>;
}) {
  const { ctx, actor } = await requirePage("/");
  const { tab: tabParam, claim } = await searchParams;
  const tab: TabId = TABS.some((t) => t.id === tabParam)
    ? (tabParam as TabId)
    : "in-progress";

  const [name, programmes, upcoming, sessions, catalogue, waiting] = await Promise.all([
    firstName(ctx, actor.userId),
    listProgrammes(ctx, actor),
    comingUp(ctx, actor),
    nextSessions(ctx, actor),
    listCatalogue(ctx, actor),
    listWaitingPlaces(ctx, actor),
  ]);
  const interested = interestedCourses(catalogue);
  const featured = newestCourses(catalogue, FEATURED_COUNT);

  const results =
    tab === "results"
      ? (
          await Promise.all(
            programmes.map(async (p) =>
              (await listAssessments(ctx, actor, p.qualificationId))
                .filter((a) => a.outcome !== null || a.score !== null)
                .map((a) => ({ ...a, programme: p.qualificationTitle })),
            ),
          )
        ).flat()
      : [];

  const comingUpCount =
    sessions.length +
    upcoming.assessmentDays.length +
    (upcoming.latestAnnouncement ? 1 : 0);
  const counts: Partial<Record<TabId, number>> = {
    "in-progress": programmes.length,
    interested: interested.length,
    "coming-up": comingUpCount,
  };

  // TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
  return (
    <div className={page.page}>
      <section className={home.hero} aria-labelledby="home-title">
        <div className={home.heroText}>
          <h1 id="home-title" className={home.heroTitle}>
            {greeting(ctx.now())}
            {name ? `, ${name}` : ""}
          </h1>
          <p className={home.heroLead}>
            Pick up where you left off, or find your next course.
          </p>
        </div>

        <Image height={438} style={{ height: "auto" }} src={hero} alt="" width={700} />
      </section>

      {actor.activePasskeys === 0 ? (
        <Alert tone="info">
          Sign in faster next time:{" "}
          <Link href="/account/passkeys">add a passkey</Link>.
        </Alert>
      ) : null}

      <PlacesWaiting places={waiting} from="/" problem={claimProblem(claim)} />

      <CourseSearch topics={catalogueTopics(catalogue)} />

      <section
        id="your-learning"
        className={home.tabs}
        aria-labelledby="your-learning-title"
      >
        <h2 id="your-learning-title" className={ui.srOnly}>
          Your learning
        </h2>
        <nav aria-label="Your learning">
          <ul className={home.tabList}>
            {TABS.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/?tab=${t.id}#your-learning`}
                  className={home.tab}
                  aria-current={t.id === tab ? "true" : undefined}
                >
                  {t.label}
                  {counts[t.id] ? (
                    <span className={home.count}>
                      {counts[t.id]}
                      <span className={ui.srOnly}> items</span>
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {tab === "in-progress" ? (
          programmes.length === 0 ? (
            <p className={home.empty}>
              You&apos;re not enrolled in a programme yet. Your facilitator will
              add you.
            </p>
          ) : (
            <ul className={home.rows}>
              {programmes.map((p) => {
                const href = p.continueTo
                  ? `/learn/section/${p.continueTo.sectionId}${p.continueTo.resume ? "?resume=1" : ""}`
                  : `/learn/${p.qualificationId}`;
                const pct = p.totalSections
                  ? Math.round((p.completedSections / p.totalSections) * 100)
                  : 0;
                return (
                  <Row
                    key={p.enrolmentId}
                    icon="learn"
                    title={
                      <Link
                        href={`/learn/${p.qualificationId}`}
                        className={styles.textLink}
                      >
                        {p.qualificationTitle}
                      </Link>
                    }
                    meta={
                      <>
                        <p className={home.rowMeta}>
                          {p.cohortName} · {STATUS[p.status]} ·{" "}
                          {p.completedSections} of {p.totalSections} sections
                        </p>
                        <div
                          className={styles.progress}
                          role="progressbar"
                          aria-valuemin={0}
                          aria-valuemax={p.totalSections}
                          aria-valuenow={p.completedSections}
                          aria-label={`${p.qualificationTitle}: ${p.completedSections} of ${p.totalSections} sections complete`}
                        >
                          <div
                            className={styles.progressFill}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </>
                    }
                    action={
                      p.continueTo ? (
                        <Link className={home.pill} href={href}>
                          {p.status === "not_started" ? "Start" : "Continue"}
                          <Icon name="next" />
                        </Link>
                      ) : null
                    }
                  />
                );
              })}
            </ul>
          )
        ) : null}

        {tab === "interested" ? (
          interested.length === 0 ? (
            <p className={home.empty}>
              Courses you mark &ldquo;I&apos;m interested&rdquo; show here.
            </p>
          ) : (
            <ul className={home.rows}>
              {interested.map((c) => (
                <Row
                  key={c.id}
                  icon="flag"
                  title={c.title}
                  meta={
                    <p className={home.rowMeta}>
                      NQF level {c.nqfLevel} · We&apos;ll be in touch when the
                      next intake opens
                    </p>
                  }
                  action={
                    <form action={courseInterestAction}>
                      <input
                        type="hidden"
                        name="qualificationId"
                        value={c.id}
                      />
                      <input type="hidden" name="interested" value="0" />
                      <SubmitButton
                        type="submit"
                        className={home.pill}
                        aria-label={`Remove your interest in ${c.title}`}
                      >
                        Remove
                      </SubmitButton>
                    </form>
                  }
                />
              ))}
            </ul>
          )
        ) : null}

        {tab === "results" ? (
          results.length === 0 ? (
            <p className={home.empty}>
              Your assessment results show here once they are released.
            </p>
          ) : (
            <ul className={home.rows}>
              {results.map((a) => (
                <Row
                  key={a.scheduleId}
                  icon="assessment"
                  title={a.title}
                  meta={
                    <>
                      <p className={home.rowMeta}>
                        {a.programme} · {moduleName(a.moduleCode)}
                      </p>
                      {a.outcome ? (
                        <p
                          className={clsx(styles.status, a.outcome === "competent" && styles.statusDone)}
                        >
                          <Icon
                            name={
                              a.outcome === "competent" ? "done" : "warning"
                            }
                          />
                          {a.outcome === "competent"
                            ? "Competent"
                            : "Not yet competent"}
                        </p>
                      ) : a.score ? (
                        <p className={styles.status}>
                          Score {a.score.raw} / {a.score.max}
                        </p>
                      ) : null}
                    </>
                  }
                  action={
                    a.latestAttemptId ? (
                      <Link
                        className={home.pill}
                        href={`/learn/attempt/${a.latestAttemptId}/result`}
                      >
                        View
                        <span className={ui.srOnly}> result: {a.title}</span>
                      </Link>
                    ) : null
                  }
                />
              ))}
            </ul>
          )
        ) : null}

        {tab === "coming-up" ? (
          comingUpCount === 0 ? (
            <p className={home.empty}>Nothing scheduled yet.</p>
          ) : (
            <ul className={home.rows}>
              {sessions.map((s) => (
                <Row
                  key={s.id}
                  icon="session"
                  title={`Live session: ${s.title}`}
                  meta={
                    <p className={home.rowMeta}>
                      {sessionFmt.format(s.startsAt)} · Zoom
                    </p>
                  }
                  action={
                    <Link className={home.pill} href={`/sessions/${s.id}`}>
                      Details
                      <span className={ui.srOnly}>: {s.title}</span>
                    </Link>
                  }
                />
              ))}
              {upcoming.assessmentDays.map((d) => (
                <Row
                  key={d.id}
                  icon="calendar"
                  title="Assessment day"
                  meta={
                    <p className={home.rowMeta}>
                      {dateFmt.format(new Date(`${d.heldOn}T00:00:00`))} ·{" "}
                      {d.venue}
                    </p>
                  }
                />
              ))}
              {upcoming.latestAnnouncement ? (
                <Row
                  icon="messages"
                  title={`Announcement: ${upcoming.latestAnnouncement.title}`}
                  action={
                    <Link
                      className={home.pill}
                      href={`/messages/announcements/${upcoming.latestAnnouncement.id}`}
                    >
                      Read
                      <span className={ui.srOnly}>
                        : {upcoming.latestAnnouncement.title}
                      </span>
                    </Link>
                  }
                />
              ) : null}
            </ul>
          )
        ) : null}

        {tab === "in-progress" || tab === "interested" ? (
          <div className={home.tabFoot}>
            <Link href="/learn" className={home.pill}>
              Go to Learn
            </Link>
          </div>
        ) : null}
      </section>

      {featured.length > 0 ? (
        <section aria-labelledby="featured" className={page.panel}>
          <div className={page.panelHead}>
            <h2 id="featured" className={page.panelTitle}>
              Featured courses
            </h2>
            <Link href="/learn/courses" className={styles.textLink}>
              See all courses
            </Link>
          </div>
          <div className={home.featured}>
            {featured.map((c) => (
              <CourseCard key={c.id} c={c} headingLevel={3} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
