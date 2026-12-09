import { cache } from "react";
import { cookies, headers } from "next/headers";
import { createPool, drizzleOn, type Database, type DbPool } from "db";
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

// New keys: older dev processes kept other shapes under `__lmsDb` and
// `__lmsDbHandle`, and those values survive hot reloads on globalThis.
const globalForDb = globalThis as unknown as {
  __lmsPool?: DbPool;
  __lmsDbBySchema?: WeakMap<object, Database>;
};

/**
 * One connection pool per server process, never closed while serving.
 *
 * Several bundles share this process and its globalThis (the proxy, the RSC
 * and SSR layers, server actions), and each has its own copy of the schema
 * module. Hot reload can also swap in a new schema module. Drizzle caches
 * column names per instance, so each schema copy gets its own (cheap) Drizzle
 * instance on the shared pool. Closing the pool when the schema differed made
 * the proxy and the pages end each other's connections mid-query
 * (CONNECTION_ENDED).
 */
export function getDb(): Database {
  globalForDb.__lmsDbBySchema ??= new WeakMap();
  let db = globalForDb.__lmsDbBySchema.get(schema);
  if (!db) {
    globalForDb.__lmsPool ??= createPool();
    db = drizzleOn(globalForDb.__lmsPool);
    globalForDb.__lmsDbBySchema.set(schema, db);
  }
  return db;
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
