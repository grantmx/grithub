import { sql } from "drizzle-orm";
import { users } from "db";
import { writeAudit } from "./audit";
import { requestMagicLink } from "./auth";
import type { ServerCtx } from "./context";
import { sendEmail, signupEmail } from "./email";
import { RATE_LIMITS, enforceRateLimit } from "./ratelimit";
import { issueToken } from "./tokens";

/**
 * Open sign-up for non-accredited short courses (ADR-022; design.md §14,
 * 2026-12-06). Anyone can create an account: name + email, then a one-time
 * link to /setup/:token (the invitation flow) where they add a passkey and
 * accept the notice. The response is the same whether or not the address
 * already has an account: an existing account gets a sign-in link instead,
 * and a deactivated one gets nothing. Rate-limited per IP and per address.
 * Accredited programmes stay invite-only.
 */

export class SignupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SignupError";
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function requestSignup(ctx: ServerCtx, input: { name: string; email: string }): Promise<void> {
  const name = input.name.replace(/\s+/g, " ").trim();
  const email = input.email.trim().toLowerCase();
  if (name.length < 2 || name.length > 120) throw new SignupError("Enter your name (up to 120 characters).");
  if (!EMAIL.test(email) || email.length > 254) throw new SignupError("Enter a valid email address.");
  await enforceRateLimit(ctx, RATE_LIMITS.signupPerIp, ctx.ipHash);
  await enforceRateLimit(ctx, RATE_LIMITS.signupPerEmail, email);

  const [existing] = await ctx.db
    .select({ id: users.id, status: users.status })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`);
  if (existing) {
    // Already registered: a sign-in link (nothing for deactivated accounts).
    if (existing.status !== "suspended") await requestMagicLink(ctx, email);
    return;
  }

  const [created] = await ctx.db
    .insert(users)
    .values({ displayName: name, email, status: "invited" })
    .onConflictDoNothing()
    .returning({ id: users.id });
  if (!created) return; // A parallel sign-up won the race; that one sends the email.
  const token = await issueToken(ctx, { userId: created.id, purpose: "invitation" });
  await sendEmail(signupEmail(email, name, `${ctx.config.appUrl}/setup/${token}`));
  await writeAudit(ctx, { action: "auth.signup.requested", actorId: created.id, entityType: "user", entityId: created.id });
}
