import { cookies } from "next/headers";
import type { AccessContext } from "@/lib/access";
import { NAV_COLLAPSED_COOKIE } from "@/lib/navCookie";
import type { ServerCtx } from "./context";
import { unreadNotificationCount } from "./notify";
import { getPreferences } from "./preferences";

/** What every shell (learner, staff, admin) needs: display settings, bell count, rail state. */
export async function shellState(ctx: ServerCtx, actor: AccessContext) {
  const [prefs, unread, jar] = await Promise.all([
    getPreferences(ctx, actor.userId),
    unreadNotificationCount(ctx, actor.userId),
    cookies(),
  ]);
  return {
    prefs,
    unread,
    navCollapsed: jar.get(NAV_COLLAPSED_COOKIE)?.value === "1",
  };
}
