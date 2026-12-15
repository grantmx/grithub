import { and, asc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { type Database, enrolments, orderLines, orderRecipients, orders, qualifications, seats, users } from "db";
import type { AccessContext } from "@/lib/access";
import { type Person, checkPeople, claimPath, normaliseEmail } from "@/lib/checkout";
import { writeAudit } from "./audit";
import { type HeldSeat, startHeldSeats } from "./monthlyGroups";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { randomToken, sha256Hex } from "./crypto";
import { APP_NAME, renderEmail, sendEmail } from "./email";
import { BUYER, ORDER_ADMIN, asDb, ownedCourseIds } from "./seats";

/**
 * Places bought for other people (phase 3 of docs/lms/bundles-and-payments.md;
 * design.md §14, 2026-12-13).
 *
 * - Each person gets one email with a claim link (/claim/<token>). Only the
 *   SHA-256 of the token is stored; it works for 30 days. Nothing is sent when
 *   it expires: the buyer can resend it or give the place to someone else.
 * - Only an account with the invited email can claim (by the link, or from
 *   the "place waiting" panel on Home and Learn, matched by account email).
 * - A course the person already has stays unclaimed and goes back to the
 *   buyer ("Already had it"), who can give it to someone else.
 * - Give to someone else stops the old link at once; the old person isn't
 *   emailed. An SDP admin can move a claimed place (withdrawing the holder's
 *   enrolment; progress is kept).
 *
 * Audits hold ids and counts only: never names or emails.
 */

export const CLAIM_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Resend email no more than once a minute per person. */
export const RESEND_GAP_MS = 60 * 1000;

export type ClaimProblem = "gone" | "claimed" | "expired" | "withdrawn" | "email" | "other";

export class ClaimError extends Error {
  constructor(
    message: string,
    public readonly code: ClaimProblem = "other",
  ) {
    super(message);
    this.name = "ClaimError";
  }
}

const CLAIM_MESSAGES: Record<Exclude<ClaimProblem, "other" | "email">, string> = {
  gone: "This link has stopped working: the place may have been given to someone else. If someone bought you a place, ask them to send it again.",
  claimed: "This place has already been claimed.",
  expired: "This link has expired. Ask the person who bought your place to send it again.",
  withdrawn: "This place is no longer available.",
};

const claimError = (code: Exclude<ClaimProblem, "other" | "email">) => new ClaimError(CLAIM_MESSAGES[code], code);

/** "14 January 2027" in South African time. */
const longDate = (d: Date) =>
  new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" }).format(d);

/** "th•••@example.com": enough to recognise, for someone signed in with another email. */
export function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, Math.min(2, local.length))}•••@${domain}`;
}

type PlaceRow = { seatId: string; status: string; qualificationId: string; title: string; kind: "accredited" | "short_course"; bundleTitle: string | null };

async function recipientPlaces(db: Database, recipientId: string): Promise<PlaceRow[]> {
  return db
    .select({
      seatId: seats.id,
      status: seats.status,
      qualificationId: seats.qualificationId,
      title: orderLines.title,
      kind: qualifications.kind,
      bundleTitle: orderLines.bundleTitle,
    })
    .from(seats)
    .innerJoin(orderLines, eq(orderLines.id, seats.orderLineId))
    .innerJoin(qualifications, eq(qualifications.id, seats.qualificationId))
    .where(eq(seats.recipientId, recipientId))
    .orderBy(asc(orderLines.createdAt));
}

const andList = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** "Customer Service Basics", or "the Front Desk bundle" when every place is in one bundle. */
export function describePlaces(places: readonly Pick<PlaceRow, "title" | "bundleTitle">[]): string {
  const bundles = new Set(places.map((p) => p.bundleTitle));
  const [only] = [...bundles];
  if (places.length > 1 && bundles.size === 1 && only) return `the ${only} bundle`;
  return andList(places.map((p) => p.title));
}

// ---------------------------------------------------------------------------
// Claim emails
// ---------------------------------------------------------------------------

type EmailCtx = Pick<ServerCtx, "db" | "config" | "now">;

/**
 * Issue a fresh 30-day link for this person and email it (the first email,
 * a resend, or the daily retry). A new link replaces any earlier one.
 */
export async function issueClaimEmail(ctx: EmailCtx, recipientId: string): Promise<boolean> {
  const [r] = await ctx.db
    .select({
      name: orderRecipients.name,
      email: orderRecipients.email,
      claimedAt: orderRecipients.claimedAt,
      replacedAt: orderRecipients.replacedAt,
      orderStatus: orders.status,
      buyerName: users.displayName,
    })
    .from(orderRecipients)
    .innerJoin(orders, eq(orders.id, orderRecipients.orderId))
    .innerJoin(users, eq(users.id, orders.buyerUserId))
    .where(eq(orderRecipients.id, recipientId));
  if (!r || r.orderStatus !== "paid" || r.claimedAt || r.replacedAt) return false;
  const open = (await recipientPlaces(ctx.db, recipientId)).filter((p) => p.status === "unclaimed");
  if (open.length === 0) return false;

  const token = randomToken();
  const expires = new Date(ctx.now().getTime() + CLAIM_TTL_MS);
  await ctx.db
    .update(orderRecipients)
    .set({ tokenHash: sha256Hex(token), tokenExpiresAt: expires })
    .where(eq(orderRecipients.id, recipientId));

  const what = describePlaces(open);
  const subject = `${r.buyerName} bought you a place on ${what}`;
  const link = `${ctx.config.appUrl}${claimPath(token)}`;
  const lines = [
    `Hi ${r.name},`,
    `${r.buyerName} bought you a place on ${what} on ${APP_NAME}.`,
    open.length > 1 ? `It includes ${andList(open.map((p) => p.title))}.` : "",
    `Claim your place by ${longDate(expires)}. Sign in, or create your account, with this email address (${r.email}) to claim it.`,
  ].filter(Boolean);
  try {
    await sendEmail({ to: r.email, subject, link, ...renderEmail({ subject, heading: "You have a place waiting", lines, link, cta: "Claim your place", now: ctx.now() }) });
  } catch (e) {
    console.error(`[claims] claim email for recipient ${recipientId} not sent: ${(e as Error).message}`);
    return false;
  }
  await ctx.db.update(orderRecipients).set({ emailSentAt: ctx.now() }).where(eq(orderRecipients.id, recipientId));
  return true;
}

/** After payment: one email per person on the order. */
export async function sendClaimEmails(ctx: EmailCtx, orderId: string): Promise<number> {
  const people = await ctx.db
    .select({ id: orderRecipients.id })
    .from(orderRecipients)
    .where(and(eq(orderRecipients.orderId, orderId), isNull(orderRecipients.emailSentAt), isNull(orderRecipients.claimedAt), isNull(orderRecipients.replacedAt)))
    .orderBy(asc(orderRecipients.sortOrder));
  let sent = 0;
  for (const p of people) if (await issueClaimEmail(ctx, p.id)) sent++;
  return sent;
}

/** Daily job: claim emails that failed to send on paid orders. */
export async function retryClaimEmails(ctx: EmailCtx): Promise<number> {
  const unsent = await ctx.db
    .select({ id: orderRecipients.id })
    .from(orderRecipients)
    .innerJoin(orders, eq(orders.id, orderRecipients.orderId))
    .where(and(eq(orders.status, "paid"), isNull(orderRecipients.emailSentAt), isNull(orderRecipients.claimedAt), isNull(orderRecipients.replacedAt)))
    .limit(25);
  let sent = 0;
  for (const p of unsent) if (await issueClaimEmail(ctx, p.id)) sent++;
  return sent;
}

// ---------------------------------------------------------------------------
// Claiming
// ---------------------------------------------------------------------------

export type ClaimLookup =
  | { state: "gone" }
  | {
      state: "open" | "claimed" | "expired" | "withdrawn";
      recipientId: string;
      buyerName: string;
      what: string;
      /** Masked: shown only to say whose place it is. */
      maskedEmail: string;
      /** The signed-in viewer's email matches (or they already claimed it). */
      forViewer: boolean;
    };

/** /claim/<token>: what the link is for, without claiming anything. */
export async function lookupClaim(ctx: Pick<ServerCtx, "db" | "now">, token: string, actor: AccessContext | null): Promise<ClaimLookup> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return { state: "gone" };
  const [r] = await ctx.db
    .select({
      id: orderRecipients.id,
      email: orderRecipients.email,
      tokenExpiresAt: orderRecipients.tokenExpiresAt,
      claimedAt: orderRecipients.claimedAt,
      claimedUserId: orderRecipients.claimedUserId,
      orderStatus: orders.status,
      buyerName: users.displayName,
    })
    .from(orderRecipients)
    .innerJoin(orders, eq(orders.id, orderRecipients.orderId))
    .innerJoin(users, eq(users.id, orders.buyerUserId))
    .where(and(eq(orderRecipients.tokenHash, sha256Hex(token)), isNull(orderRecipients.replacedAt)));
  if (!r) return { state: "gone" };
  const places = await recipientPlaces(ctx.db, r.id);
  let viewerEmail: string | null = null;
  if (actor) {
    const [me] = await ctx.db.select({ email: users.email }).from(users).where(eq(users.id, actor.userId));
    viewerEmail = me ? normaliseEmail(me.email) : null;
  }
  const state = r.claimedAt
    ? "claimed"
    : r.orderStatus !== "paid" || !places.some((p) => p.status === "unclaimed")
      ? "withdrawn"
      : r.tokenExpiresAt && r.tokenExpiresAt <= ctx.now()
        ? "expired"
        : "open";
  return {
    state,
    recipientId: r.id,
    buyerName: r.buyerName,
    what: describePlaces(places),
    maskedEmail: maskEmail(r.email),
    forViewer: actor !== null && (r.claimedUserId === actor.userId || viewerEmail === normaliseEmail(r.email)),
  };
}

/**
 * Claim this person's places for the signed-in account, which must have the
 * invited email. Courses they already have stay unclaimed for the buyer to
 * give to someone else. Short courses enrol them at once; accredited places
 * wait for staff like any paid seat. Claiming twice is harmless.
 */
export async function claimPlaces(ctx: ServerCtx, actor: AccessContext | null, recipientId: string): Promise<{ claimed: number; returned: number }> {
  const a = await authorize(ctx, actor, BUYER, "order.place.claim");
  const now = ctx.now();
  const result = await ctx.db.transaction(async (tx) => {
    const [r] = await tx
      .select({
        id: orderRecipients.id,
        orderId: orderRecipients.orderId,
        email: orderRecipients.email,
        tokenExpiresAt: orderRecipients.tokenExpiresAt,
        claimedAt: orderRecipients.claimedAt,
        claimedUserId: orderRecipients.claimedUserId,
        replacedAt: orderRecipients.replacedAt,
      })
      .from(orderRecipients)
      .where(eq(orderRecipients.id, recipientId))
      .for("update");
    if (!r || r.replacedAt) throw claimError("gone");
    if (r.claimedAt) {
      if (r.claimedUserId === a.userId) return { claimed: 0, returned: 0, again: true };
      throw claimError("claimed");
    }
    const [me] = await tx.select({ email: users.email }).from(users).where(eq(users.id, a.userId));
    if (!me || normaliseEmail(me.email) !== normaliseEmail(r.email)) {
      throw new ClaimError(`This place is for ${maskEmail(r.email)}. Sign out, then sign in with that email to claim it.`, "email");
    }
    const [o] = await tx.select({ status: orders.status }).from(orders).where(eq(orders.id, r.orderId));
    if (o?.status !== "paid") throw claimError("withdrawn");
    if (r.tokenExpiresAt && r.tokenExpiresAt <= now) throw claimError("expired");

    const open = await tx
      .select({ id: seats.id, qualificationId: seats.qualificationId, kind: qualifications.kind, bundleId: orderLines.bundleId })
      .from(seats)
      .innerJoin(qualifications, eq(qualifications.id, seats.qualificationId))
      .innerJoin(orderLines, eq(orderLines.id, seats.orderLineId))
      .where(and(eq(seats.recipientId, r.id), eq(seats.status, "unclaimed")))
      .for("update", { of: seats });
    if (open.length === 0) throw claimError("withdrawn");

    const db = asDb(tx);
    const owned = await ownedCourseIds(db, a.userId, open.map((s) => s.qualificationId));
    let claimed = 0;
    const held: HeldSeat[] = [];
    for (const s of open) {
      if (owned.has(s.qualificationId)) continue; // goes back to the buyer
      await tx.update(seats).set({ status: "claimed", userId: a.userId }).where(and(eq(seats.id, s.id), eq(seats.status, "unclaimed")));
      claimed++;
      held.push({ seatId: s.id, qualificationId: s.qualificationId, kind: s.kind, bundleId: s.bundleId });
    }
    // Short courses enrol at once; monthly courses join the next group, bundles in order (ADR-025).
    const enrolled = await startHeldSeats(db, a.userId, held, now);
    await tx.update(orderRecipients).set({ claimedAt: now, claimedUserId: a.userId, tokenHash: null, tokenExpiresAt: null }).where(eq(orderRecipients.id, r.id));
    const auditCtx = { db, ipHash: ctx.ipHash };
    for (const enrolmentId of enrolled) {
      await writeAudit(auditCtx, { action: "learner.enrolled", actorId: a.userId, entityType: "enrolment", entityId: enrolmentId, after: { orderId: r.orderId } });
    }
    await writeAudit(auditCtx, {
      action: "order.place.claimed",
      actorId: a.userId,
      entityType: "order",
      entityId: r.orderId,
      after: { recipientId: r.id, seats: claimed, returned: open.length - claimed, enrolments: enrolled.length },
    });
    return { claimed, returned: open.length - claimed, again: false };
  });
  return { claimed: result.claimed, returned: result.returned };
}

/** /claim/<token> for a signed-in viewer: find the person, then claim. */
export async function claimByToken(ctx: ServerCtx, actor: AccessContext | null, token: string): Promise<string> {
  const found = await lookupClaim(ctx, token, actor);
  if (found.state === "gone") throw claimError("gone");
  await claimPlaces(ctx, actor, found.recipientId);
  return found.recipientId;
}

export type ClaimResult = {
  buyerName: string;
  claimed: { qualificationId: string; title: string; kind: "accredited" | "short_course"; placed: boolean }[];
  /** Courses the claimer already had: these stay with the buyer. */
  returned: string[];
};

/** /claimed/<recipientId>: what the signed-in person just claimed. */
export async function getClaimResult(ctx: ServerCtx, actor: AccessContext | null, recipientId: string): Promise<ClaimResult | null> {
  const a = await authorize(ctx, actor, BUYER, "order.place.result");
  const [r] = await ctx.db
    .select({ buyerName: users.displayName })
    .from(orderRecipients)
    .innerJoin(orders, eq(orders.id, orderRecipients.orderId))
    .innerJoin(users, eq(users.id, orders.buyerUserId))
    .where(and(eq(orderRecipients.id, recipientId), eq(orderRecipients.claimedUserId, a.userId)));
  if (!r) return null;
  const places = await recipientPlaces(ctx.db, recipientId);
  return {
    buyerName: r.buyerName,
    claimed: places
      .filter((p) => p.status === "claimed" || p.status === "placed")
      .map((p) => ({ qualificationId: p.qualificationId, title: p.title, kind: p.kind, placed: p.status === "placed" })),
    returned: places.filter((p) => p.status === "unclaimed").map((p) => p.title),
  };
}

export type WaitingPlace = { recipientId: string; buyerName: string; what: string };

/**
 * Home and Learn: places bought for the signed-in person's email that they
 * haven't claimed yet (so a lost email doesn't matter).
 */
export async function listWaitingPlaces(ctx: ServerCtx, actor: AccessContext): Promise<WaitingPlace[]> {
  const [me] = await ctx.db.select({ email: users.email }).from(users).where(eq(users.id, actor.userId));
  if (!me) return [];
  const rows = await ctx.db
    .select({ id: orderRecipients.id, buyerName: users.displayName })
    .from(orderRecipients)
    .innerJoin(orders, eq(orders.id, orderRecipients.orderId))
    .innerJoin(users, eq(users.id, orders.buyerUserId))
    .where(
      and(
        sql`lower(${orderRecipients.email}) = ${normaliseEmail(me.email)}`,
        isNull(orderRecipients.claimedAt),
        isNull(orderRecipients.replacedAt),
        eq(orders.status, "paid"),
        or(isNull(orderRecipients.tokenExpiresAt), gt(orderRecipients.tokenExpiresAt, ctx.now())),
      ),
    )
    .orderBy(asc(orderRecipients.createdAt))
    .limit(20);
  const out: WaitingPlace[] = [];
  for (const r of rows) {
    const open = (await recipientPlaces(ctx.db, r.id)).filter((p) => p.status === "unclaimed");
    if (open.length) out.push({ recipientId: r.id, buyerName: r.buyerName, what: describePlaces(open) });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The buyer: Resend email, Give to someone else
// ---------------------------------------------------------------------------

async function buyersRecipient(db: Database, buyerUserId: string, orderId: string, recipientId: string) {
  const [r] = await db
    .select({
      id: orderRecipients.id,
      email: orderRecipients.email,
      sortOrder: orderRecipients.sortOrder,
      claimedAt: orderRecipients.claimedAt,
      replacedAt: orderRecipients.replacedAt,
      emailSentAt: orderRecipients.emailSentAt,
      orderStatus: orders.status,
    })
    .from(orderRecipients)
    .innerJoin(orders, eq(orders.id, orderRecipients.orderId))
    .where(and(eq(orderRecipients.id, recipientId), eq(orderRecipients.orderId, orderId), eq(orders.buyerUserId, buyerUserId)));
  return r ?? null;
}

const openSeatCount = async (db: Database, recipientId: string) =>
  (await db.select({ id: seats.id }).from(seats).where(and(eq(seats.recipientId, recipientId), eq(seats.status, "unclaimed")))).length;

/** Resend email: a fresh 30-day link (the old one stops working). */
export async function resendClaim(ctx: ServerCtx, actor: AccessContext | null, orderId: string, recipientId: string): Promise<void> {
  const a = await authorize(ctx, actor, BUYER, "order.place.resend");
  const r = await buyersRecipient(ctx.db, a.userId, orderId, recipientId);
  if (!r || r.replacedAt) throw claimError("gone");
  if (r.orderStatus !== "paid") throw claimError("withdrawn");
  if (r.claimedAt) throw claimError("claimed");
  if ((await openSeatCount(ctx.db, r.id)) === 0) throw claimError("withdrawn");
  if (r.emailSentAt && ctx.now().getTime() - r.emailSentAt.getTime() < RESEND_GAP_MS) {
    throw new ClaimError("We sent it a moment ago: give it a few minutes to arrive.");
  }
  if (!(await issueClaimEmail(ctx, r.id))) throw new ClaimError("The email couldn't be sent. Try again in a few minutes.");
  await writeAudit(ctx, { action: "order.place.resent", actorId: a.userId, entityType: "order", entityId: orderId, after: { recipientId: r.id } });
}

function checkOnePerson(person: Person): Person {
  const checked = checkPeople([person], "");
  if (!checked.ok) throw new ClaimError(checked.rowErrors[0] ?? checked.message);
  return checked.others[0]!;
}

/**
 * Give to someone else: this person's unclaimed places (waiting, expired or
 * "already had it") go to a new person, who gets a claim email. The old link
 * stops at once; the old person isn't emailed.
 */
export async function giveToSomeoneElse(
  ctx: ServerCtx,
  actor: AccessContext | null,
  orderId: string,
  recipientId: string,
  person: Person,
): Promise<{ recipientId: string; emailed: boolean }> {
  const a = await authorize(ctx, actor, BUYER, "order.place.reassign");
  const next = checkOnePerson(person);
  const now = ctx.now();
  const moved = await ctx.db.transaction(async (tx) => {
    const db = asDb(tx);
    const r = await buyersRecipient(db, a.userId, orderId, recipientId);
    if (!r || r.replacedAt) throw claimError("gone");
    if (r.orderStatus !== "paid") throw claimError("withdrawn");
    if (!r.claimedAt && normaliseEmail(r.email) === next.email) {
      throw new ClaimError("That's who it's for now: use Resend email to send them a new link.");
    }
    const [created] = await tx
      .insert(orderRecipients)
      .values({ orderId, name: next.name, email: next.email, sortOrder: r.sortOrder })
      .returning({ id: orderRecipients.id });
    const seatRows = await tx
      .update(seats)
      .set({ recipientId: created!.id })
      .where(and(eq(seats.recipientId, r.id), eq(seats.status, "unclaimed")))
      .returning({ id: seats.id });
    if (seatRows.length === 0) throw new ClaimError("There's no unclaimed place to give.");
    if (!r.claimedAt) {
      await tx.update(orderRecipients).set({ replacedAt: now, tokenHash: null, tokenExpiresAt: null }).where(eq(orderRecipients.id, r.id));
    }
    return { id: created!.id, seats: seatRows.length };
  });
  const emailed = await issueClaimEmail(ctx, moved.id);
  await writeAudit(ctx, {
    action: "order.place.reassigned",
    actorId: a.userId,
    entityType: "order",
    entityId: orderId,
    after: { from: recipientId, to: moved.id, seats: moved.seats },
  });
  return { recipientId: moved.id, emailed };
}

// ---------------------------------------------------------------------------
// SDP admins: move a claimed place
// ---------------------------------------------------------------------------

/**
 * Move a claimed place to someone else (e.g. the employee left): the holder's
 * enrolment from it is withdrawn (progress kept), the place becomes unclaimed
 * and the new person gets a claim email. The old holder isn't emailed.
 */
export async function movePlace(
  ctx: ServerCtx,
  actor: AccessContext | null,
  seatId: string,
  person: Person,
  reason: string,
): Promise<{ orderId: string; emailed: boolean }> {
  const admin = await authorize(ctx, actor, ORDER_ADMIN, "admin.orders.move_place");
  const why = reason.trim();
  if (why.length < 3 || why.length > 500) throw new ClaimError("Give a short reason (3 to 500 characters).");
  const next = checkOnePerson(person);
  const moved = await ctx.db.transaction(async (tx) => {
    const [s] = await tx
      .select({ id: seats.id, status: seats.status, enrolmentId: seats.enrolmentId, orderId: orderLines.orderId, orderStatus: orders.status })
      .from(seats)
      .innerJoin(orderLines, eq(orderLines.id, seats.orderLineId))
      .innerJoin(orders, eq(orders.id, orderLines.orderId))
      .where(eq(seats.id, seatId))
      .for("update", { of: seats });
    if (!s) throw new ClaimError("Place not found.");
    if (s.orderStatus !== "paid") throw new ClaimError("Only places on a paid order can be moved.");
    if (s.status !== "claimed" && s.status !== "placed") {
      throw new ClaimError("Only a claimed place can be moved. The buyer can give an unclaimed place to someone else from their order.");
    }
    const withdrawn = s.enrolmentId
      ? await tx
          .update(enrolments)
          .set({ status: "withdrawn" })
          .where(and(eq(enrolments.id, s.enrolmentId), eq(enrolments.status, "active")))
          .returning({ id: enrolments.id })
      : [];
    const [created] = await tx
      .insert(orderRecipients)
      .values({ orderId: s.orderId, name: next.name, email: next.email, moveReason: why, sortOrder: 1000 })
      .returning({ id: orderRecipients.id });
    await tx
      .update(seats)
      .set({ status: "unclaimed", userId: null, enrolmentId: null, placedAt: null, recipientId: created!.id })
      .where(eq(seats.id, s.id));
    return { orderId: s.orderId, recipientId: created!.id, enrolmentWithdrawn: withdrawn.length > 0 };
  });
  const emailed = await issueClaimEmail(ctx, moved.recipientId);
  await writeAudit(ctx, {
    action: "admin.order.place_moved",
    actorId: admin.userId,
    entityType: "order",
    entityId: moved.orderId,
    after: { seatId, recipientId: moved.recipientId, enrolmentWithdrawn: moved.enrolmentWithdrawn },
  });
  return { orderId: moved.orderId, emailed };
}
