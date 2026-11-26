import { and, asc, eq, sql } from "drizzle-orm";
import { roleGrants, users } from "db";
import type { ServerCtx } from "./context";
import { createSession } from "./session";

/**
 * Local development sign-in bypass.
 *
 * Under `next dev` (NODE_ENV "development") on a localhost origin, the proxy
 * signs every visitor in without a magic link or passkey, and the passkey
 * step-up for staff screens is skipped. It signs in as LMS_DEV_LOGIN_EMAIL
 * when set, otherwise as the first active SDP admin (or, failing that, the
 * first active user). Set LMS_DEV_LOGIN_EMAIL=off to use the real sign-in.
 * It is off in every other case: production builds, tests, previews and any
 * non-localhost origin.
 */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export type DevLogin = { email: string | null } | null;

export function devLogin(
  env: Record<string, string | undefined> = process.env,
): DevLogin {
  if (env.NODE_ENV !== "development") return null;
  const raw = env.LMS_DEV_LOGIN_EMAIL?.trim().toLowerCase() ?? "";
  if (["off", "false", "0", "no"].includes(raw)) return null;
  const origin = env.WEBAUTHN_ORIGIN || env.NEXT_PUBLIC_APP_URL;
  if (!origin) return null;
  try {
    if (!LOCAL_HOSTS.has(new URL(origin).hostname)) return null;
  } catch {
    return null;
  }
  return { email: raw || null };
}

export const devBypassActive = (
  env: Record<string, string | undefined> = process.env,
): boolean => devLogin(env) !== null;

async function devUserId(
  ctx: Pick<ServerCtx, "db">,
  email: string | null,
): Promise<string | null> {
  if (email) {
    const [user] = await ctx.db
      .select({ id: users.id })
      .from(users)
      .where(
        and(sql`lower(${users.email}) = ${email}`, eq(users.status, "active")),
      );
    return user?.id ?? null;
  }
  const [admin] = await ctx.db
    .select({ id: users.id })
    .from(users)
    .innerJoin(roleGrants, eq(roleGrants.userId, users.id))
    .where(and(eq(users.status, "active"), eq(roleGrants.role, "sdp_admin")))
    .orderBy(asc(users.createdAt))
    .limit(1);
  if (admin) return admin.id;
  const [anyone] = await ctx.db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.status, "active"))
    .orderBy(asc(users.createdAt))
    .limit(1);
  return anyone?.id ?? null;
}

/**
 * Create a session for the dev login user. Returns null (and logs a hint)
 * when the bypass is off or no matching active user exists.
 */
export async function createDevSession(
  ctx: Pick<ServerCtx, "db" | "ipHash" | "now">,
): Promise<{ token: string; expiresAt: Date } | null> {
  const login = devLogin();
  if (!login) return null;
  const userId = await devUserId(ctx, login.email);
  if (!userId) {
    console.warn(
      login.email
        ? "[auth] LMS_DEV_LOGIN_EMAIL does not match an active user; dev login bypass skipped."
        : "[auth] No active user in the database; dev login bypass skipped.",
    );
    return null;
  }
  return createSession(ctx, userId, "magic_link");
}
