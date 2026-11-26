import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { NAV_COLLAPSED_COOKIE } from "@/lib/navCookie";
import { unreadNotificationCount } from "@/lib/server/notify";
import { getPreferences } from "@/lib/server/preferences";
import { getActor, getServerCtx } from "@/lib/server/request";

// Learner area: /, /learn/…, /library, /messages/…, /notifications, /sessions/…, /more (proxy enforces sign-in + setup).
export default async function LearnLayout({
  children,
}: {
  children: ReactNode;
}) {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  if (!actor) redirect("/signin");
  const [prefs, unread, jar] = await Promise.all([
    getPreferences(ctx, actor.userId),
    unreadNotificationCount(ctx, actor.userId),
    cookies(),
  ]);
  const navCollapsed = jar.get(NAV_COLLAPSED_COOKIE)?.value === "1";
  return (
    <AppShell prefs={prefs} navCollapsed={navCollapsed} unread={unread}>
      {children}
    </AppShell>
  );
}
