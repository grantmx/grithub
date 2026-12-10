import Link from "next/link";
import type { Metadata } from "next";
import { markAllReadAction } from "@/app/(learn)/comms-actions";
import { Icon } from "@/components/Icon";
import type { IconName } from "@/components/icons.generated";
import styles from "@/components/comms/learner.module.css";
import { Notice } from "@/components/comms/learner/Notice";
import { fmtDateTime } from "@/components/comms/learner/format";
import learn from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import { listNotifications } from "@/lib/server/notify";
import { requirePage } from "@/lib/server/page";
import { SubmitButton } from "@/components/SubmitButton";

export const metadata: Metadata = { title: "Notifications" };

const KIND_ICON: Record<string, IconName> = {
  announcement: "messages",
  discussion: "reply",
  message: "messages",
  ticket: "help",
  session: "session",
};

/** In-app notifications (L19): newest first, unread marked, each links to its item. */
export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string }>;
}) {
  const { ctx, actor } = await requirePage("/notifications");
  const sp = await searchParams;
  const items = await listNotifications(ctx, actor);
  const unread = items.filter((n) => !n.readAt).length;
  return (
    <div className={page.page}>
      {/* TODO(copy) */}
      <PageHero
        art="messages"
        title="Notifications"
        byline={
          <>
            {unread > 0 ? `${unread} unread. ` : "You're all caught up. "}
            <Link href="/profile#email" className={learn.textLink}>
              Choose which emails you get
            </Link>
          </>
        }
        actions={
          unread > 0 ? (
            <form action={markAllReadAction}>
              <SubmitButton type="submit" className={learn.secondary}>
                Mark all as read
              </SubmitButton>
            </form>
          ) : null
        }
      />
      <Notice done={sp.done} />
      <section className={page.panel} aria-label="Notifications">
        {items.length === 0 ? (
          // TODO(copy)
          <p className={styles.empty}>
            Nothing new. Announcements, replies and updates will show here.
          </p>
        ) : (
          <ul className={styles.items}>
            {items.map((n) => (
              <li key={n.id} className={styles.item}>
                <Link
                  prefetch={false}
                  href={`/notifications/${n.id}`}
                  className={styles.itemLink}
                >
                  {n.readAt ? (
                    <span className={styles.dotSpace} />
                  ) : (
                    <span className={styles.dot} aria-hidden="true" />
                  )}
                  <Icon name={KIND_ICON[n.kind] ?? "note"} />
                  <span className={styles.itemBody}>
                    <span
                      className={n.readAt ? undefined : styles.itemTitle}
                      style={
                        n.readAt ? { color: "var(--color-link)" } : undefined
                      }
                    >
                      {n.readAt ? null : (
                        <span className={styles.srOnly}>Unread: </span>
                      )}
                      {n.title}
                    </span>
                  </span>
                  <span className={styles.time}>
                    {fmtDateTime(n.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
