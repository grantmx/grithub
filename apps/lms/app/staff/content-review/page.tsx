import Link from "next/link";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import {
  approveShortCourseAction,
  resolveFlagAction,
} from "@/app/staff/content-review/actions";
import { Icon } from "@/components/Icon";
import { ReviewGroupsTable } from "@/components/review/ReviewGroupsTable";
import {
  StageSwitch,
  doneMessage,
  viewerFor,
  withAs,
} from "@/components/review/ReviewPageView";
import styles from "@/components/review/review.module.css";
import ui from "@/components/ui.module.css";
import {
  type Counts,
  type ModuleReview,
  moduleFullyApproved,
  reviewOverview,
  shortCourseFullyApproved,
  shortCourseShown,
} from "@/lib/server/contentReview";
import { shortCourseReviewState } from "@/lib/server/shortCourseApproval";
import { requirePage } from "@/lib/server/page";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";
import { moduleName, moduleHeading } from "@/lib/moduleLabel";
import { withParam } from "@/lib/returnUrl";
import clsx from "clsx";

export const metadata: Metadata = { title: "Content review" };

function Progress({ c }: { c: Counts }) {
  const pct = (n: number) => `${c.total ? (n / c.total) * 100 : 0}%`;
  return (
    <div className={styles.progress} aria-hidden="true">
      <div className={styles.progressOk} style={{ width: pct(c.approved) }} />
      <div
        className={styles.progressMod}
        style={{ width: pct(c.waitingModerator) }}
      />
    </div>
  );
}

/**
 * One short course or module. Fully approved ones collapse to a single line
 * (title, "Approved", count) that opens in place; they always start closed
 * (design.md §14, 2026-12-08).
 */
function ReviewBlock({
  id,
  heading,
  approvedOf,
  collapsed,
  children,
}: {
  id: string;
  heading: ReactNode;
  approvedOf: string;
  collapsed: boolean;
  children: ReactNode;
}) {
  if (!collapsed) {
    return (
      <section
        className={clsx(styles.module, styles.panel)}
        aria-labelledby={id}
      >
        <h2 id={id} className={ui.h} style={{ margin: 0 }}>
          {heading}
        </h2>
        {children}
      </section>
    );
  }
  return (
    <details className={clsx(styles.doneBlock, styles.panel)}>
      <summary className={styles.doneSummary}>
        <h2 id={id} className={clsx(ui.h, styles.doneTitle)}>
          {heading}
        </h2>
        <span className={clsx(ui.chip, styles.doneChip)}>
          <Icon name="correct" size={16} /> Approved
        </span>
        <span className={styles.counts}>{approvedOf} approved</span>
      </summary>
      <div className={styles.module}>{children}</div>
    </details>
  );
}

/**
 * Content review overview (design.md §14, 2026-12-03): per module, progress per
 * stage and module-wide reviewer notes, then every lesson, topic and brief.
 * Assessors and moderators see only what waits for them ("Nothing to review."
 * when empty); SDP admins read everything, read-only.
 */
export default async function ContentReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ as?: string; show?: string; error?: string; done?: string }>;
}) {
  const sp = await searchParams;
  const path = "/staff/content-review";
  const { ctx, actor } = await requirePage(path);
  const viewer = viewerFor(actor, sp.as);
  const all = await reviewOverview(ctx, actor);
  // Short courses (ADR-022) are approved as a whole by an SDP admin or super
  // admin; they never enter the assessor and moderator queues.
  const mods = all.filter((m) => m.course.kind === "accredited");
  const approvesCourses =
    actor.roles.has("sdp_admin") || actor.roles.has("super_admin");
  const shortCourses = new Map<
    string,
    { title: string; modules: ModuleReview[] }
  >();
  if (approvesCourses) {
    for (const m of all) {
      if (m.course.kind !== "short_course") continue;
      const c = shortCourses.get(m.course.id) ?? {
        title: m.course.title,
        modules: [],
      };
      c.modules.push(m);
      shortCourses.set(m.course.id, c);
    }
  }
  const courseStates = new Map(
    await Promise.all(
      [...shortCourses.keys()].map(
        async (id) =>
          [id, await shortCourseReviewState(ctx, actor, id)] as const,
      ),
    ),
  );
  // Reviewers see only what waits for their stage unless they choose All
  // (design.md §14, 2026-12-15); read-only viewers see everything.
  const everything = viewer.stage !== null && sp.show === "all";
  const showAll = viewer.stage === null || everything;
  // Fully approved short courses are left out for reviewers (design.md §14, 2026-12-14).
  const shownCourses = [...shortCourses.entries()].filter(([id]) =>
    shortCourseShown(courseStates.get(id)!, !showAll),
  );
  const mineOf = (c: Counts) =>
    viewer.stage === "assessor"
      ? c.waitingAssessor
      : viewer.stage === "moderator"
        ? c.waitingModerator
        : 0;
  const asPath = withAs(path, actor, sp.as);
  const base = everything ? withParam(asPath, "show", "all") : asPath;
  // Modules with nothing for this reviewer (no items at their stage, no open
  // module notes) are left out, so an empty queue reads as empty.
  const shown = showAll
    ? mods
    : mods.filter(
        (m) =>
          m.groups.some((g) => mineOf(g.counts) > 0) ||
          m.flags.some((f) => f.status === "open"),
      );

  return (
    // One panel per module on the grey page, not the shell's single panel (design.md §14, 2026-12-09).
    <div
      className={ui.stack}
      style={{ maxWidth: "102.4rem" }}
      data-own-panels=""
    >
      {/* Title, intro and messages in their own panel at the top. */}
      <header className={clsx(ui.stack, styles.panel)}>
        <h1 className={ui.h1} style={{ margin: 0 }}>
          Content review
        </h1>
        <p className={ui.muted} style={{ margin: 0 }}>
          Every lesson text, question and practical brief is approved by an
          assessor and then by a different moderator before learners see it.
          Short courses are approved once, as a whole, by an SDP admin.
          {viewer.stage
            ? ` You are reviewing as ${viewer.stage}.`
            : " Read-only."}
        </p>
        <StageSwitch actor={actor} as={sp.as} path={everything ? withParam(path, "show", "all") : path} />
        {viewer.stage ? (
          // Waiting for me / All (design.md §14, 2026-12-15).
          <nav aria-label="Show" className={ui.chips}>
            <Link prefetch={false} href={asPath} className={everything ? ui.chip : ui.chipActive} aria-current={everything ? undefined : "page"}>
              Waiting for me
            </Link>
            <Link prefetch={false} href={withParam(asPath, "show", "all")} className={everything ? ui.chipActive : ui.chip} aria-current={everything ? "page" : undefined}>
              All
            </Link>
          </nav>
        ) : null}
        {sp.error ? (
          <Alert role="alert" tone="error">
            {sp.error}
          </Alert>
        ) : null}
        {sp.done?.startsWith("all_done:") ? (
          // Approve all on the last page waiting for this reviewer (design.md §14, 2026-12-09).
          <Alert role="status" tone="success">
            {doneMessage(sp.done.slice(9))} Nothing else is waiting for you.
          </Alert>
        ) : null}
        {sp.done === "course_approved" ? (
          <Alert role="status" tone="success">
            Course approved. Its final exam is open. Publish it on Admin →
            Courses to list it on Learn.
          </Alert>
        ) : null}
      </header>

      {shownCourses.map(([courseId, c]) => {
        const st = courseStates.get(courseId)!;
        const counts: Counts = {
          total: 0,
          waitingAssessor: 0,
          waitingModerator: 0,
          sentBack: 0,
          approved: 0,
        };
        for (const m of c.modules)
          for (const k of Object.keys(counts) as (keyof Counts)[])
            counts[k] += m.counts[k];
        const groups = c.modules.flatMap((m) =>
          m.groups.map((g) => ({ ...g, module: m })),
        );
        const done = shortCourseFullyApproved(st);
        return (
          <ReviewBlock
            key={courseId}
            id={`c-${courseId}`}
            heading={
              <>
                {c.title} <span className={ui.chip}>Short course</span>
              </>
            }
            approvedOf={`${counts.approved} of ${counts.total}`}
            collapsed={done && !everything}
          >
            {/* Course preview (design.md §14, 2026-12-06). */}
            <p>
              <Link href={`/preview/${courseId}`}>Preview as learner</Link>
            </p>
            <Progress c={counts} />
            <p className={styles.counts}>
              <span>
                <strong>
                  {counts.approved} of {counts.total}
                </strong>{" "}
                approved
              </span>
              {st.openNotes ? (
                <span className={ui.statusWarn}>
                  {st.openNotes} reviewer notes to check
                </span>
              ) : null}
              <span>
                Final exam:{" "}
                {st.examOpen ? "open" : "opens when the course is approved"}
              </span>
            </p>
            {done ? null : (
              <form action={approveShortCourseAction} className={ui.stack}>
                <input type="hidden" name="qualificationId" value={courseId} />
                <input type="hidden" name="back" value={base} />
                <p className={ui.hint}>
                  Open the lessons below to read them first. Approving the
                  course approves {st.pending} waiting item(s)
                  {st.openNotes
                    ? `, marks ${st.openNotes} reviewer note(s) as checked`
                    : ""}{" "}
                  and opens the final exam.
                </p>
                <div>
                  <SubmitButton type="submit" className={ui.button}>
                    Approve whole course
                  </SubmitButton>
                </div>
              </form>
            )}
            {groups.length ? (
              // Rows fetched when opened (design.md §14, 2026-12-09).
              <ReviewGroupsTable
                moduleIds={c.modules.map((m) => m.id)}
                summary={`Lessons and final exam questions (${groups.length})`}
                caption={`${c.title}: lessons and final exam questions`}
                variant="course"
                stage={null}
              />
            ) : null}
          </ReviewBlock>
        );
      })}

      {mods.length === 0 && shortCourses.size === 0 ? (
        <p className={clsx(ui.muted, styles.panel)}>
          Nothing to review yet. Content appears here once it is imported or
          written.
        </p>
      ) : shown.length === 0 && shownCourses.length === 0 ? (
        <p className={clsx(ui.muted, styles.panel)}>Nothing to review.</p>
      ) : null}

      {shown.map((m) => {
        const groups = showAll
          ? m.groups
          : m.groups.filter((g) => mineOf(g.counts) > 0);
        const openFlags = m.flags.filter((f) => f.status === "open");
        return (
          <ReviewBlock
            key={m.id}
            id={`m-${m.id}`}
            heading={moduleHeading(m.code, m.title)}
            approvedOf={`${m.counts.approved} of ${m.counts.total}`}
            collapsed={moduleFullyApproved(m) && !everything}
          >
            <p className={styles.counts} style={{ alignItems: "center" }}>
              {/* Start on the module's first page waiting for you; Approve all then moves on (design.md §14, 2026-12-09). */}
              {viewer.stage && groups[0] ? (
                <Link
                  href={withAs(groups[0].href, actor, sp.as)}
                  className={ui.button}
                >
                  Start reviewing
                </Link>
              ) : null}
              <Link href={`/preview/${m.course.id}`}>
                Preview {m.course.title} as learner
              </Link>
            </p>
            <Progress c={m.counts} />
            <p className={styles.counts}>
              <span>
                <strong>
                  {m.counts.approved} of {m.counts.total}
                </strong>{" "}
                approved
              </span>
              <span>{m.counts.waitingModerator} waiting for the moderator</span>
              <span>{m.counts.waitingAssessor} waiting for the assessor</span>
              {m.counts.sentBack ? (
                <span className={ui.statusWarn}>
                  {m.counts.sentBack} sent back
                </span>
              ) : null}
            </p>

            {m.flags.length ? (
              <div className={openFlags.length ? styles.boxWarn : styles.box}>
                <p className={styles.boxTitle}>
                  Notes for the whole module
                  {openFlags.length
                    ? `: ${openFlags.length} to check`
                    : ": all checked"}
                </p>
                <ul className={styles.flagList}>
                  {m.flags.map((f) => (
                    <li key={f.id} className={styles.flag}>
                      <p
                        className={clsx(styles.flagText, f.status === "resolved" && styles.flagDone)}
                      >
                        {f.status === "resolved" ? (
                          <>
                            <Icon name="correct" size={16} />{" "}
                            <span className={ui.srOnly}>Checked: </span>
                          </>
                        ) : null}
                        {f.note}
                        {f.sourceRef ? (
                          <span className={ui.hint}> ({f.sourceRef})</span>
                        ) : null}
                      </p>
                      {f.status === "open" && viewer.stage ? (
                        <form action={resolveFlagAction}>
                          <input type="hidden" name="flagId" value={f.id} />
                          <input type="hidden" name="back" value={base} />
                          <SubmitButton type="submit" className={ui.secondary}>
                            Checked
                          </SubmitButton>
                        </form>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {groups.length ? (
              // Rows fetched when opened (design.md §14, 2026-12-09).
              <ReviewGroupsTable
                moduleIds={[m.id]}
                summary={`Lessons, questions and briefs (${groups.length}${viewer.stage && !everything ? " with items waiting for you" : ""})`}
                caption={`${moduleName(m.code)}: lessons, assessment questions and briefs`}
                variant="module"
                stage={viewer.stage}
                asSuffix={withAs("", actor, sp.as)}
                showAll={everything}
              />
            ) : (
              <p className={ui.muted}>
                Nothing in this module is waiting for you.
              </p>
            )}
          </ReviewBlock>
        );
      })}
    </div>
  );
}
