import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import styles from "@/components/comms/learner.module.css";
import { ExternalLink } from "@/components/comms/learner/ExternalLink";
import { fmtRange } from "@/components/comms/learner/format";
import learn from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import { CommsError } from "@/lib/server/comms";
import { getSessionForViewer } from "@/lib/server/liveSessions";
import { markReadByLink } from "@/lib/server/notify";
import { requirePage } from "@/lib/server/page";
import { Alert } from "@/components/Alert";
import { moduleHeading } from "@/lib/moduleLabel";

export const metadata: Metadata = { title: "Live session" };

const ATTENDANCE: Record<string, string> = {
  present: "You attended",
  late: "You attended (joined late)",
  absent: "Marked absent",
  excused: "Excused",
};

/**
 * One live session (design.md §14, 2026-11-08): Zoom join link (always
 * visible unless cancelled), calendar file, recording afterwards, and the
 * learner's attendance. TODO(copy): wording to be supplied by GRIT Hub.
 */
export default async function SessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const path = `/sessions/${sessionId}`;
  const { ctx, actor } = await requirePage(path);
  let v;
  try {
    v = await getSessionForViewer(ctx, actor, sessionId);
  } catch (e) {
    if (e instanceof CommsError) notFound();
    throw e;
  }
  await markReadByLink(ctx, actor.userId, path);
  const s = v.session;
  const cancelled = s.cancelledAt !== null;
  const past = s.endsAt < ctx.now();

  return (
    <div className={page.page}>
      <PageHero
        art="messages"
        crumb={
          <>
            <Link
              href={`/learn/${v.qualificationId}`}
              className={learn.textLink}
            >
              Programme
            </Link>{" "}
            › Live session
          </>
        }
        title={s.title}
        byline={
          <>
            <Icon name="session" /> {fmtRange(s.startsAt, s.endsAt)} (South
            African time) · Zoom
          </>
        }
        actions={
          !cancelled && !past ? (
            <>
              <ExternalLink href={s.joinUrl} className={learn.button}>
                Join on Zoom
              </ExternalLink>
              <Link
                prefetch={false}
                href={`${path}/ics`}
                className={learn.secondary}
                download
              >
                <Icon name="calendar" /> Add to calendar
              </Link>
            </>
          ) : null
        }
      />

      <section aria-labelledby="details" className={page.panel}>
        <h2 id="details" className={page.panelTitle}>
          Details
        </h2>
        {cancelled ? (
          <Alert role="status" tone="error">
            This session was cancelled.
          </Alert>
        ) : null}
        <p className={styles.itemMeta}>
          {v.cohortName}
          {v.module ? ` · ${moduleHeading(v.module.code, v.module.title)}` : ""}
        </p>
        {s.details ? <p className={styles.postText}>{s.details}</p> : null}
      </section>

      {past && !cancelled ? (
        <section aria-labelledby="after" className={page.panel}>
          <h2 id="after" className={page.panelTitle}>
            After the session
          </h2>
          {v.attendance ? (
            <p className={v.attendance === "absent" ? styles.warn : styles.ok}>
              <Icon
                name={v.attendance === "absent" ? "warning" : "done"}
                size={18}
              />{" "}
              {ATTENDANCE[v.attendance]}
            </p>
          ) : null}
          {s.recordingUrl ? (
            <ExternalLink href={s.recordingUrl}>
              Watch the recording
            </ExternalLink>
          ) : (
            <p className={styles.hint}>No recording has been added yet.</p>
          )}
        </section>
      ) : null}
    </div>
  );
}
