import { cache } from "react";
import { cookies, headers } from "next/headers";
import { createDb, type Database, type DbHandle } from "db";
import * as schema from "db/schema";
import type { AccessContext } from "@/lib/access";
import type { ServerCtx } from "./context";
import { hmacHex } from "./crypto";
import { readAuthConfig } from "./env";
import { loadAccessContext, sessionCookieName } from "./session";

/**
 * Next.js-bound helpers (cookies, headers). Business logic lives in the
 * other lib/server modules and takes an explicit ServerCtx.
 */

// A new key: older dev processes kept a bare Drizzle client under `__lmsDb`
// (no close()), and that value survives hot reloads on globalThis.
const globalForDb = globalThis as unknown as {
  __lmsDbHandle?: DbHandle;
  __lmsDbSchema?: typeof schema;
};

/**
 * One pooled client per server process. In dev, hot reload can swap in a new
 * schema module (e.g. after a column is added) while the old client survives
 * on globalThis; Drizzle's column-name cache in that client would then return
 * undefined for the new columns. Rebuild the client when the schema changes.
 */
export function getDb(): Database {
  const cached = globalForDb.__lmsDbHandle;
  if (cached && globalForDb.__lmsDbSchema !== schema) {
    // Closing is best effort: queries still running on the old pool finish first.
    if (typeof cached.close === "function") void cached.close().catch(() => undefined);
    globalForDb.__lmsDbHandle = undefined;
  }
  if (!globalForDb.__lmsDbHandle) {
    globalForDb.__lmsDbHandle = createDb();
    globalForDb.__lmsDbSchema = schema;
  }
  return globalForDb.__lmsDbHandle.db;
}

export function clientIp(h: Headers): string | null {
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip") || null;
}

/**
 * One ServerCtx per request: React `cache` memoises it for the length of a
 * server render, so a layout and its page share the same object (and so the
 * cached `getActor` below). Outside a render (server actions) it is a plain call.
 */
export const getServerCtx = cache(async function getServerCtx(): Promise<ServerCtx> {
  // Touch request headers first: this marks the route as dynamic (never
  // prerendered), so config is only read at request time.
  const h = await headers();
  const config = readAuthConfig();
  const ip = clientIp(h);
  return {
    db: getDb(),
    config,
    ipHash: ip ? hmacHex(config.sessionSecret, ip) : null,
    now: () => new Date(),
  };
});

/**
 * The signed-in actor, loaded once per render: the area layout and the page
 * both ask for it, and without the cache each paid for the session and role
 * queries again.
 */
export const getActor = cache(async function getActor(
  ctx?: ServerCtx,
): Promise<AccessContext | null> {
  const c = ctx ?? (await getServerCtx());
  const jar = await cookies();
  return loadAccessContext(
    c,
    jar.get(sessionCookieName(c.config.secureCookies))?.value,
  );
});

export async function setSessionCookie(
  ctx: ServerCtx,
  token: string,
  expiresAt: Date,
) {
  (await cookies()).set(sessionCookieName(ctx.config.secureCookies), token, {
    httpOnly: true,
    secure: ctx.config.secureCookies,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(ctx: ServerCtx) {
  (await cookies()).delete(sessionCookieName(ctx.config.secureCookies));
}

const CHALLENGE_COOKIE = "lms_webauthn";

export async function setChallengeCookie(ctx: ServerCtx, challengeId: string) {
  (await cookies()).set(CHALLENGE_COOKIE, challengeId, {
    httpOnly: true,
    secure: ctx.config.secureCookies,
    sameSite: "strict",
    path: "/",
    maxAge: 5 * 60,
  });
}

export async function takeChallengeCookie(): Promise<string | undefined> {
  const jar = await cookies();
  const value = jar.get(CHALLENGE_COOKIE)?.value;
  jar.delete(CHALLENGE_COOKIE);
  return value;
}
