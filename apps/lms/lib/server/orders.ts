import { resolve4 } from "node:dns/promises";
import { and, desc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import {
  type Database,
  cohorts,
  enrolments,
  orderLines,
  orders,
  qualifications,
  seats,
  users,
} from "db";
import type { AccessContext, Requirement } from "@/lib/access";
import { canBuy, formatPrice } from "@/lib/courseOffer";
import {
  type PayfastConfig,
  type PayfastMode,
  PAYFAST_ITN_HOSTS,
  PAYFAST_ITN_RANGES,
  amountToCents,
  checkoutFields,
  ipInRanges,
  itnParamString,
  itnSignatureValid,
  parseItn,
  parseOrderReference,
  processUrl,
  readPayfastConfig,
  validateUrl,
} from "@/lib/payfast";
import { ORG } from "@/lib/tenant";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { renderEmail, sendEmail } from "./email";

/**
 * Buying single courses with PayFast (phase 1 of
 * docs/lms/bundles-and-payments.md; ADR-024; design.md §14, 2026-12-13).
 *
 * - Buy creates a pending order and the browser goes on to PayFast.
 * - PayFast's ITN (server to server) is the ONLY proof of payment. It is
 *   checked by signature, source address, merchant, amount and PayFast's
 *   validate call, then fulfilled in one transaction keyed on the order, so
 *   a repeated ITN never enrols anyone twice. The return URL never marks an
 *   order paid.
 * - A short course enrols the buyer at once; an accredited programme creates
 *   a paid seat that staff complete (QCTO details, cohort). Enrolling the
 *   holder in a cohort of that programme places the seat (trigger, 0038).
 * - Refunds are made in PayFast, then marked here by an SDP admin.
 *
 * Audits hold ids, amounts and counts only: never names, emails or the ITN
 * body (it carries the buyer's name and email).
 */

const LEARNER: Requirement = { kind: "user" };
const BUYER: Requirement = { kind: "user", allowDuringSetup: true };
const ADMIN: Requirement = { kind: "roles", anyOf: ["sdp_admin"], stepUp: true };

/** Unpaid orders are cancelled after this long (design.md §14, 2026-12-13). */
export const ORDER_EXPIRY_MS = 24 * 60 * 60 * 1000;
/** A refunded seat shows "Refunded" on Learn for this long. */
export const REFUNDED_NOTE_MS = 30 * 24 * 60 * 60 * 1000;

export type OrderStatus = "pending" | "paid" | "failed" | "cancelled" | "refunded";
export type SeatStatus = "unclaimed" | "claimed" | "placed" | "withdrawn";

/** Why Buy didn't go ahead; the course page shows BUY_MESSAGES[code]. */
export type BuyProblem = "closed" | "unavailable" | "enrolled" | "paid" | "owned" | "free";

export const BUY_MESSAGES: Record<BuyProblem, string> = {
  closed: "Buying courses isn't open yet.",
  unavailable: "This course can't be bought right now.",
  enrolled: "You're already enrolled on this course.",
  paid: "You've already paid for this course.",
  owned: "You already have every course in this bundle.",
  free: "The courses you don't have yet are free: enrol on them from their course pages.",
};

export class OrderError extends Error {
  constructor(
    message: string,
    public readonly code: BuyProblem | "other" = "other",
  ) {
    super(message);
    this.name = "OrderError";
  }
}

const buyError = (code: BuyProblem) => new OrderError(BUY_MESSAGES[code], code);

/** "GRIT-1001" */
export const orderReference = (n: number) => `${ORG.orderPrefix}-${n}`;
export const orderPath = (id: string) => `/orders/${id}`;

/** Purchases are on when PayFast is configured (lib/payfast.ts). */
export const purchasesOn = (env: Record<string, string | undefined> = process.env) =>
  readPayfastConfig(env) !== null;

// A transaction is used exactly like the database for these queries.
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
const asDb = (tx: Tx) => tx as unknown as Database; // same query API; only $client differs

// ---------------------------------------------------------------------------
// Buying
// ---------------------------------------------------------------------------

/**
 * Buy one course for yourself. Reuses the buyer's pending order for the same
 * course (pressing Buy twice never makes two orders). The price is read from
 * the course here; nothing about the amount comes from the browser.
 */
export async function startCourseOrder(
  ctx: ServerCtx,
  actor: AccessContext | null,
  qualificationId: string,
  config: PayfastConfig | null = readPayfastConfig(),
): Promise<{ orderId: string; reused: boolean }> {
  const a = await authorize(ctx, actor, LEARNER, "order.start");
  if (!config) throw buyError("closed");
  const [course] = await ctx.db
    .select({
      id: qualifications.id,
      title: qualifications.title,
      kind: qualifications.kind,
      status: qualifications.status,
      archivedAt: qualifications.archivedAt,
      priceCents: qualifications.priceCents,
    })
    .from(qualifications)
    .where(eq(qualifications.id, qualificationId));
  if (!course || course.status !== "active" || course.archivedAt !== null || !canBuy(course))
    throw buyError("unavailable");

  const owned = await ownedCourseIds(ctx.db, a.userId, [course.id]);
  if (owned.size) throw buyError((await hasWaitingSeat(ctx.db, a.userId, course.id)) ? "paid" : "enrolled");
  return placeOrder(ctx, a.userId, [{ qualificationId: course.id, title: course.title, unitCents: course.priceCents! }]);
}

/**
 * The courses among `qualificationIds` this person already has: an active or
 * completed enrolment in any cohort of it, or a paid seat waiting for staff.
 */
export async function ownedCourseIds(db: Database, userId: string, qualificationIds: string[]): Promise<Set<string>> {
  if (qualificationIds.length === 0) return new Set();
  const enrolled = await db
    .select({ id: cohorts.qualificationId })
    .from(enrolments)
    .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
    .where(and(eq(enrolments.userId, userId), inArray(cohorts.qualificationId, qualificationIds), inArray(enrolments.status, ["active", "completed"])));
  const waiting = await db
    .select({ id: seats.qualificationId })
    .from(seats)
    .where(and(eq(seats.userId, userId), inArray(seats.qualificationId, qualificationIds), eq(seats.status, "claimed")));
  return new Set([...enrolled, ...waiting].map((r) => r.id));
}

/**
 * What an order bought, for lists and PayFast's item name: each bundle's
 * title once, then any courses bought on their own.
 */
const ITEMS = sql<string>`string_agg(DISTINCT coalesce(${orderLines.bundleTitle}, ${orderLines.title}), ', ')`;

export async function orderItems(db: Database, orderId: string): Promise<string> {
  const [row] = await db.select({ items: ITEMS }).from(orderLines).where(eq(orderLines.orderId, orderId));
  return row?.items ?? "";
}

export type NewOrderLine = {
  qualificationId: string;
  title: string;
  unitCents: number;
  /** Set when the course is bought as part of a bundle. */
  bundle?: { id: string; title: string };
};

const lineKey = (l: { qualificationId: string; unitCents: number; bundleId: string | null }) =>
  `${l.qualificationId}:${l.unitCents}:${l.bundleId ?? ""}`;

/**
 * Create a pending order, or return the buyer's pending order from the last
 * 24 hours with exactly the same lines and prices (pressing Buy twice never
 * makes two orders). Prices come from the caller, which read them from the
 * database; nothing about the amount comes from the browser.
 */
export async function placeOrder(ctx: ServerCtx, buyerUserId: string, lines: NewOrderLine[]): Promise<{ orderId: string; reused: boolean }> {
  const totalCents = lines.reduce((t, l) => t + l.unitCents, 0);
  if (lines.length === 0 || totalCents <= 0) throw buyError("unavailable");
  const want = lines.map((l) => lineKey({ ...l, bundleId: l.bundle?.id ?? null })).sort().join("|");

  const since = new Date(ctx.now().getTime() - ORDER_EXPIRY_MS);
  const candidates = await ctx.db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.buyerUserId, buyerUserId), eq(orders.status, "pending"), eq(orders.totalCents, totalCents), gt(orders.createdAt, since)))
    .orderBy(desc(orders.createdAt))
    .limit(20);
  if (candidates.length) {
    const existing = await ctx.db
      .select({ orderId: orderLines.orderId, qualificationId: orderLines.qualificationId, unitCents: orderLines.unitCents, bundleId: orderLines.bundleId })
      .from(orderLines)
      .where(inArray(orderLines.orderId, candidates.map((c) => c.id)));
    for (const c of candidates) {
      const got = existing.filter((l) => l.orderId === c.id).map(lineKey).sort().join("|");
      if (got === want) return { orderId: c.id, reused: true };
    }
  }

  const orderId = await ctx.db.transaction(async (tx) => {
    const [order] = await tx.insert(orders).values({ buyerUserId, totalCents }).returning({ id: orders.id });
    await tx.insert(orderLines).values(
      lines.map((l) => ({
        orderId: order!.id,
        kind: l.bundle ? ("bundle" as const) : ("course" as const),
        qualificationId: l.qualificationId,
        unitCents: l.unitCents,
        title: l.title.slice(0, 300),
        bundleId: l.bundle?.id ?? null,
        bundleTitle: l.bundle?.title.slice(0, 300) ?? null,
      })),
    );
    return order!.id;
  });
  await writeAudit(ctx, {
    action: "order.created",
    actorId: buyerUserId,
    entityType: "order",
    entityId: orderId,
    after: { courses: lines.length, bundleId: lines[0]?.bundle?.id ?? null, totalCents },
  });
  return { orderId, reused: false };
}

/**
 * The form that takes the buyer to PayFast: only for their own pending order.
 * Signed again on every request, from the order as stored.
 */
export async function checkoutForm(
  ctx: ServerCtx,
  actor: AccessContext | null,
  orderId: string,
  config: PayfastConfig | null = readPayfastConfig(),
): Promise<{ action: string; fields: [string, string][] } | null> {
  const a = await authorize(ctx, actor, BUYER, "order.checkout");
  if (!config) return null;
  const [row] = await ctx.db
    .select({ number: orders.number, status: orders.status, totalCents: orders.totalCents, email: users.email })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.buyerUserId))
    .where(and(eq(orders.id, orderId), eq(orders.buyerUserId, a.userId)));
  if (!row || row.status !== "pending") return null;
  const base = ctx.config.appUrl;
  return {
    action: processUrl(config.mode),
    fields: checkoutFields(config, {
      returnUrl: `${base}${orderPath(orderId)}`,
      cancelUrl: `${base}${orderPath(orderId)}/cancel`,
      notifyUrl: `${base}/api/payfast/itn`,
      email: row.email,
      reference: orderReference(row.number),
      amountCents: row.totalCents,
      itemName: (await orderItems(ctx.db, orderId)) || orderReference(row.number),
    }),
  };
}

/** The buyer came back through PayFast's cancel link: an unpaid order is cancelled. */
export async function cancelOwnOrder(ctx: ServerCtx, actor: AccessContext | null, orderId: string): Promise<boolean> {
  const a = await authorize(ctx, actor, BUYER, "order.cancel");
  const [row] = await ctx.db
    .update(orders)
    .set({ status: "cancelled", cancelledAt: ctx.now() })
    .where(and(eq(orders.id, orderId), eq(orders.buyerUserId, a.userId), eq(orders.status, "pending")))
    .returning({ id: orders.id });
  if (row) {
    await writeAudit(ctx, { action: "order.cancelled", actorId: a.userId, entityType: "order", entityId: row.id, after: { by: "buyer" } });
  }
  return Boolean(row);
}

// ---------------------------------------------------------------------------
// Reading orders
// ---------------------------------------------------------------------------

export type OrderLineView = {
  qualificationId: string;
  /** The bundle this course was bought in, if any. */
  bundleTitle: string | null;
  kind: "accredited" | "short_course";
  title: string;
  quantity: number;
  unitCents: number;
  seats: { id: string; status: SeatStatus; enrolmentId: string | null }[];
};

export type OrderView = {
  id: string;
  reference: string;
  status: OrderStatus;
  totalCents: number;
  createdAt: Date;
  paidAt: Date | null;
  cancelledAt: Date | null;
  refundedAt: Date | null;
  payfastPaymentId: string | null;
  lines: OrderLineView[];
};

async function loadOrder(
  db: Database,
  where: ReturnType<typeof and>,
): Promise<{ view: OrderView; buyerUserId: string; refundReason: string | null } | null> {
  const [o] = await db
    .select({
      id: orders.id,
      number: orders.number,
      status: orders.status,
      totalCents: orders.totalCents,
      createdAt: orders.createdAt,
      paidAt: orders.paidAt,
      cancelledAt: orders.cancelledAt,
      refundedAt: orders.refundedAt,
      refundReason: orders.refundReason,
      payfastPaymentId: orders.payfastPaymentId,
      buyerUserId: orders.buyerUserId,
    })
    .from(orders)
    .where(where);
  if (!o) return null;
  const lines = await db
    .select({
      id: orderLines.id,
      qualificationId: orderLines.qualificationId,
      kind: qualifications.kind,
      title: orderLines.title,
      bundleTitle: orderLines.bundleTitle,
      quantity: orderLines.quantity,
      unitCents: orderLines.unitCents,
    })
    .from(orderLines)
    .innerJoin(qualifications, eq(qualifications.id, orderLines.qualificationId))
    .where(eq(orderLines.orderId, o.id))
    .orderBy(orderLines.createdAt);
  const seatRows = lines.length
    ? await db
        .select({ id: seats.id, lineId: seats.orderLineId, status: seats.status, enrolmentId: seats.enrolmentId })
        .from(seats)
        .where(inArray(seats.orderLineId, lines.map((l) => l.id)))
        .orderBy(seats.createdAt)
    : [];
  return {
    buyerUserId: o.buyerUserId,
    refundReason: o.refundReason,
    view: {
      id: o.id,
      reference: orderReference(o.number),
      status: o.status,
      totalCents: o.totalCents,
      createdAt: o.createdAt,
      paidAt: o.paidAt,
      cancelledAt: o.cancelledAt,
      refundedAt: o.refundedAt,
      payfastPaymentId: o.payfastPaymentId,
      lines: lines.map(({ id, ...l }) => ({
        ...l,
        seats: seatRows.filter((s) => s.lineId === id).map((s) => ({ id: s.id, status: s.status, enrolmentId: s.enrolmentId })),
      })),
    },
  };
}

/** The buyer's own order (/orders/<id>). Null for anyone else's. */
export async function getOwnOrder(ctx: ServerCtx, actor: AccessContext | null, orderId: string): Promise<OrderView | null> {
  const a = await authorize(ctx, actor, BUYER, "order.view");
  const o = await loadOrder(ctx.db, and(eq(orders.id, orderId), eq(orders.buyerUserId, a.userId)));
  if (!o) return null;
  return o.view;
}

export type OrderSummary = {
  id: string;
  reference: string;
  status: OrderStatus;
  totalCents: number;
  createdAt: Date;
  items: string;
};

/** Profile → Orders: the buyer's orders, newest first. */
export async function listOwnOrders(ctx: ServerCtx, actor: AccessContext | null): Promise<OrderSummary[]> {
  const a = await authorize(ctx, actor, LEARNER, "order.list");
  const rows = await ctx.db
    .select({
      id: orders.id,
      number: orders.number,
      status: orders.status,
      totalCents: orders.totalCents,
      createdAt: orders.createdAt,
      items: ITEMS,
    })
    .from(orders)
    .innerJoin(orderLines, eq(orderLines.orderId, orders.id))
    .where(eq(orders.buyerUserId, a.userId))
    .groupBy(orders.id)
    .orderBy(desc(orders.createdAt))
    .limit(200);
  return rows.map(({ number, ...r }) => ({ ...r, reference: orderReference(number) }));
}

export type SeatNote = {
  qualificationId: string;
  title: string;
  state: "paid" | "refunded";
  orderId: string;
};

/**
 * Learn: paid seats waiting for staff ("Paid — we'll be in touch…") and
 * seats refunded in the last month ("Refunded").
 */
export async function listOwnSeatNotes(ctx: ServerCtx, actor: AccessContext): Promise<SeatNote[]> {
  const since = new Date(ctx.now().getTime() - REFUNDED_NOTE_MS);
  const rows = await ctx.db
    .select({
      qualificationId: seats.qualificationId,
      title: qualifications.title,
      status: seats.status,
      orderId: orderLines.orderId,
      orderStatus: orders.status,
      withdrawnAt: seats.withdrawnAt,
    })
    .from(seats)
    .innerJoin(orderLines, eq(orderLines.id, seats.orderLineId))
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .innerJoin(qualifications, eq(qualifications.id, seats.qualificationId))
    .where(
      and(
        eq(seats.userId, actor.userId),
        sql`(${seats.status} = 'claimed' OR (${seats.status} = 'withdrawn' AND ${orders.status} = 'refunded' AND ${seats.withdrawnAt} > ${since.toISOString()}::timestamptz))`,
      ),
    )
    .orderBy(desc(seats.createdAt));
  const seen = new Set<string>();
  const out: SeatNote[] = [];
  for (const r of rows) {
    if (seen.has(r.qualificationId)) continue;
    seen.add(r.qualificationId);
    out.push({ qualificationId: r.qualificationId, title: r.title, state: r.status === "claimed" ? "paid" : "refunded", orderId: r.orderId });
  }
  return out;
}

/** The course page: does the viewer hold a paid seat that staff haven't placed yet? */
export async function hasWaitingSeat(db: Database, userId: string, qualificationId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: seats.id })
    .from(seats)
    .where(and(eq(seats.userId, userId), eq(seats.qualificationId, qualificationId), eq(seats.status, "claimed")))
    .limit(1);
  return Boolean(row);
}

// ---------------------------------------------------------------------------
// PayFast ITN
// ---------------------------------------------------------------------------

export type ItnDeps = {
  config: PayfastConfig | null;
  /** Is this client address one of PayFast's? */
  sourceAllowed: (ip: string | null) => Promise<boolean>;
  /** PayFast's own confirmation of the ITN ("VALID"). */
  validate: (mode: PayfastMode, paramString: string) => Promise<boolean>;
};

export type ItnResult =
  | { http: 200; outcome: "paid" | "duplicate" | "failed" | "cancelled" | "ignored" }
  | { http: 400; outcome: "rejected"; reason: string }
  | { http: 500; outcome: "error" };

/** Published ranges first; then the addresses PayFast's hosts resolve to now. */
export async function payfastSourceAllowed(ip: string | null): Promise<boolean> {
  if (!ip) return false;
  if (ipInRanges(ip, PAYFAST_ITN_RANGES)) return true;
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  const lists = await Promise.all(PAYFAST_ITN_HOSTS.map((h) => resolve4(h).catch(() => [] as string[])));
  return lists.some((l) => l.includes(v4));
}

export async function payfastValidate(mode: PayfastMode, paramString: string): Promise<boolean> {
  const res = await fetch(validateUrl(mode), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: paramString,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`PayFast validate returned HTTP ${res.status}`);
  return (await res.text()).trim() === "VALID";
}

export const defaultItnDeps = (): ItnDeps => ({
  config: readPayfastConfig(),
  sourceAllowed: payfastSourceAllowed,
  validate: payfastValidate,
});

/**
 * Handle one ITN. Rejections answer 400 and are audited with a reason code
 * (never the body). A transient failure answers 500 so PayFast retries.
 */
export async function handleItn(ctx: ServerCtx, body: string, ip: string | null, deps: ItnDeps): Promise<ItnResult> {
  const reject = async (reason: string, orderId: string | null = null): Promise<ItnResult> => {
    await writeAudit(ctx, { action: "order.itn.rejected", entityType: "order", entityId: orderId, after: { reason } });
    return { http: 400, outcome: "rejected", reason };
  };
  const { config } = deps;
  if (!config) return reject("purchases_off");
  if (body.length > 20_000) return reject("too_large");
  const pairs = parseItn(body);
  const get = (k: string) => pairs.find(([key]) => key === k)?.[1];

  if (!itnSignatureValid(pairs, config.passphrase)) return reject("signature");
  if (!(await deps.sourceAllowed(ip))) return reject("source");
  if (get("merchant_id") !== config.merchantId) return reject("merchant");
  const number = parseOrderReference(ORG.orderPrefix, get("m_payment_id"));
  if (number === null) return reject("reference");
  const [order] = await ctx.db
    .select({ id: orders.id, status: orders.status, totalCents: orders.totalCents, payfastPaymentId: orders.payfastPaymentId })
    .from(orders)
    .where(eq(orders.number, number));
  if (!order) return reject("unknown_order");
  if (amountToCents(get("amount_gross")) !== order.totalCents) return reject("amount", order.id);
  const pfPaymentId = get("pf_payment_id")?.trim() ?? "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(pfPaymentId)) return reject("payment_id", order.id);

  let valid: boolean;
  try {
    valid = await deps.validate(config.mode, itnParamString(pairs));
  } catch (e) {
    console.error(`[payfast] validate failed: ${(e as Error).message}`);
    return { http: 500, outcome: "error" };
  }
  if (!valid) return reject("not_valid", order.id);

  const status = get("payment_status");
  if (status === "COMPLETE") {
    const result = await fulfilOrder(ctx, order.id, pfPaymentId);
    if (result === "paid") await sendOrderConfirmation(ctx, order.id).catch(() => undefined);
    return { http: 200, outcome: result === "paid" ? "paid" : "duplicate" };
  }
  if (status === "FAILED" || status === "CANCELLED") {
    const next = status === "FAILED" ? "failed" : "cancelled";
    const [row] = await ctx.db
      .update(orders)
      .set({ status: next, ...(next === "cancelled" ? { cancelledAt: ctx.now() } : {}) })
      .where(and(eq(orders.id, order.id), eq(orders.status, "pending")))
      .returning({ id: orders.id });
    if (row) await writeAudit(ctx, { action: next === "failed" ? "order.failed" : "order.cancelled", entityType: "order", entityId: order.id, after: { by: "payfast" } });
    return { http: 200, outcome: next };
  }
  return { http: 200, outcome: "ignored" };
}

/**
 * Mark the order paid and fulfil it, once. A late payment on a cancelled or
 * failed order is still accepted (money was taken). Returns "duplicate" when
 * the order was already paid (a repeated ITN).
 */
export async function fulfilOrder(ctx: ServerCtx, orderId: string, pfPaymentId: string): Promise<"paid" | "duplicate"> {
  const now = ctx.now();
  const outcome = await ctx.db.transaction(async (tx) => {
    const [paid] = await tx
      .update(orders)
      .set({ status: "paid", paidAt: now, payfastPaymentId: pfPaymentId, cancelledAt: null })
      .where(and(eq(orders.id, orderId), inArray(orders.status, ["pending", "failed", "cancelled"])))
      .returning({ id: orders.id, buyerUserId: orders.buyerUserId, totalCents: orders.totalCents });
    if (!paid) return { kind: "duplicate" as const };

    const lines = await tx
      .select({ id: orderLines.id, qualificationId: orderLines.qualificationId, quantity: orderLines.quantity, kind: qualifications.kind })
      .from(orderLines)
      .innerJoin(qualifications, eq(qualifications.id, orderLines.qualificationId))
      .where(eq(orderLines.orderId, orderId));
    let seatCount = 0;
    const enrolled: string[] = [];
    for (const line of lines) {
      for (let i = 0; i < line.quantity; i++) {
        const [seat] = await tx
          .insert(seats)
          .values({ orderLineId: line.id, qualificationId: line.qualificationId, userId: paid.buyerUserId })
          .returning({ id: seats.id });
        seatCount++;
        if (line.kind === "short_course" && i === 0) {
          const enrolmentId = await enrolOnOpenCohort(asDb(tx), paid.buyerUserId, line.qualificationId, seat!.id, now);
          if (enrolmentId) enrolled.push(enrolmentId);
        }
      }
    }
    const auditCtx = { db: asDb(tx), ipHash: null };
    for (const enrolmentId of enrolled) {
      await writeAudit(auditCtx, { action: "learner.enrolled", actorId: paid.buyerUserId, entityType: "enrolment", entityId: enrolmentId, after: { orderId } });
    }
    await writeAudit(auditCtx, { action: "order.paid", entityType: "order", entityId: orderId, after: { totalCents: paid.totalCents, seats: seatCount, enrolments: enrolled.length } });
    return { kind: "paid" as const };
  });
  if (outcome.kind === "duplicate") {
    // A second, different payment for the same order needs a person to refund it.
    const [o] = await ctx.db.select({ pf: orders.payfastPaymentId }).from(orders).where(eq(orders.id, orderId));
    if (o?.pf && o.pf !== pfPaymentId) {
      await writeAudit(ctx, { action: "order.itn.repeat_payment", entityType: "order", entityId: orderId, after: { reason: "second_payment" } });
    }
  }
  return outcome.kind;
}

/**
 * Enrol the buyer on the course's open cohort and place the seat. Without an
 * open cohort the seat stays claimed and shows on Paid seats for staff.
 */
async function enrolOnOpenCohort(db: Database, userId: string, qualificationId: string, seatId: string, now: Date): Promise<string | null> {
  const [cohort] = await db
    .select({ id: cohorts.id })
    .from(cohorts)
    .where(and(eq(cohorts.qualificationId, qualificationId), eq(cohorts.openEnrolment, true)))
    .limit(1);
  if (!cohort) return null;
  const [existing] = await db
    .select({ id: enrolments.id, status: enrolments.status })
    .from(enrolments)
    .where(and(eq(enrolments.userId, userId), eq(enrolments.cohortId, cohort.id)));
  let enrolmentId: string;
  if (existing) {
    enrolmentId = existing.id;
    // Coming back after a refund or withdrawal: the old progress is kept.
    if (existing.status === "withdrawn") await db.update(enrolments).set({ status: "active" }).where(eq(enrolments.id, existing.id));
  } else {
    const [row] = await db.insert(enrolments).values({ userId, cohortId: cohort.id }).returning({ id: enrolments.id });
    enrolmentId = row!.id;
  }
  // The enrolments trigger has usually placed it already; this covers an
  // enrolment that was active before (no status change, so no trigger).
  await db
    .update(seats)
    .set({ status: "placed", enrolmentId, placedAt: now })
    .where(and(eq(seats.id, seatId), eq(seats.status, "claimed")));
  return enrolmentId;
}

/** The order confirmation email. Sets confirmation_sent_at; the daily job retries failures. */
export async function sendOrderConfirmation(ctx: Pick<ServerCtx, "db" | "config" | "now">, orderId: string): Promise<boolean> {
  const [o] = await ctx.db
    .select({ number: orders.number, status: orders.status, totalCents: orders.totalCents, sentAt: orders.confirmationSentAt, email: users.email })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.buyerUserId))
    .where(eq(orders.id, orderId));
  if (!o || o.status !== "paid" || o.sentAt) return false;
  const lines = await ctx.db
    .select({ title: orderLines.title, kind: qualifications.kind })
    .from(orderLines)
    .innerJoin(qualifications, eq(qualifications.id, orderLines.qualificationId))
    .where(eq(orderLines.orderId, orderId));
  const ref = orderReference(o.number);
  const subject = `Order ${ref} confirmed`;
  const link = `${ctx.config.appUrl}${orderPath(orderId)}`;
  const body = [
    `We've received your payment of ${formatPrice(o.totalCents)} for ${await orderItems(ctx.db, orderId)}.`,
    `Order number: ${ref}.`,
    lines.some((l) => l.kind === "short_course") ? "Your course is ready: open it from Learn." : "",
    lines.some((l) => l.kind === "accredited") ? "We'll be in touch to complete your registration." : "",
  ].filter(Boolean);
  try {
    await sendEmail({ to: o.email, subject, link, ...renderEmail({ subject, heading: "Thank you for your order", lines: body, link, cta: "View your order" }) });
  } catch (e) {
    console.error(`[orders] confirmation for ${ref} not sent: ${(e as Error).message}`);
    return false;
  }
  await ctx.db.update(orders).set({ confirmationSentAt: ctx.now() }).where(eq(orders.id, orderId));
  return true;
}

// ---------------------------------------------------------------------------
// Daily housekeeping (Vercel Cron)
// ---------------------------------------------------------------------------

export async function runOrderHousekeeping(ctx: ServerCtx): Promise<{ expired: number; confirmations: number }> {
  const cutoff = new Date(ctx.now().getTime() - ORDER_EXPIRY_MS);
  const expired = await ctx.db
    .update(orders)
    .set({ status: "cancelled", cancelledAt: ctx.now() })
    .where(and(eq(orders.status, "pending"), lt(orders.createdAt, cutoff)))
    .returning({ id: orders.id });
  if (expired.length) {
    await writeAudit(ctx, { action: "order.expired", entityType: "order", after: { count: expired.length } });
  }
  const unsent = await ctx.db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, "paid"), isNull(orders.confirmationSentAt)))
    .limit(25);
  let confirmations = 0;
  for (const o of unsent) if (await sendOrderConfirmation(ctx, o.id)) confirmations++;
  return { expired: expired.length, confirmations };
}

// ---------------------------------------------------------------------------
// Admin → Orders (SDP admins)
// ---------------------------------------------------------------------------

export type AdminOrderRow = OrderSummary & { buyerName: string; paidAt: Date | null };

export async function listOrdersForAdmin(
  ctx: ServerCtx,
  actor: AccessContext | null,
  filter: { status?: OrderStatus } = {},
): Promise<AdminOrderRow[]> {
  await authorize(ctx, actor, ADMIN, "admin.orders.list");
  const rows = await ctx.db
    .select({
      id: orders.id,
      number: orders.number,
      status: orders.status,
      totalCents: orders.totalCents,
      createdAt: orders.createdAt,
      paidAt: orders.paidAt,
      buyerName: users.displayName,
      items: ITEMS,
    })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.buyerUserId))
    .innerJoin(orderLines, eq(orderLines.orderId, orders.id))
    .where(filter.status ? eq(orders.status, filter.status) : undefined)
    .groupBy(orders.id, users.displayName)
    .orderBy(desc(orders.createdAt))
    .limit(500);
  return rows.map(({ number, ...r }) => ({ ...r, reference: orderReference(number) }));
}

export type PaidSeatRow = {
  seatId: string;
  orderId: string;
  reference: string;
  userId: string;
  learnerName: string;
  learnerEmail: string;
  qualificationId: string;
  title: string;
  paidAt: Date | null;
};

/** Paid seats waiting for staff: QCTO details and a cohort (oldest first). */
export async function listPaidSeats(ctx: ServerCtx, actor: AccessContext | null): Promise<PaidSeatRow[]> {
  await authorize(ctx, actor, ADMIN, "admin.orders.paid_seats");
  const rows = await ctx.db
    .select({
      seatId: seats.id,
      orderId: orders.id,
      number: orders.number,
      userId: users.id,
      learnerName: users.displayName,
      learnerEmail: users.email,
      qualificationId: seats.qualificationId,
      title: qualifications.title,
      paidAt: orders.paidAt,
    })
    .from(seats)
    .innerJoin(orderLines, eq(orderLines.id, seats.orderLineId))
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .innerJoin(users, eq(users.id, seats.userId))
    .innerJoin(qualifications, eq(qualifications.id, seats.qualificationId))
    .where(and(eq(seats.status, "claimed"), eq(orders.status, "paid")))
    .orderBy(orders.paidAt)
    .limit(500);
  return rows.map(({ number, ...r }) => ({ ...r, reference: orderReference(number) }));
}

export type AdminOrderView = OrderView & {
  buyer: { id: string; name: string; email: string };
  refundReason: string | null;
};

export async function getOrderForAdmin(ctx: ServerCtx, actor: AccessContext | null, orderId: string): Promise<AdminOrderView | null> {
  await authorize(ctx, actor, ADMIN, "admin.orders.view");
  const o = await loadOrder(ctx.db, eq(orders.id, orderId));
  if (!o) return null;
  const [buyer] = await ctx.db
    .select({ id: users.id, name: users.displayName, email: users.email })
    .from(users)
    .where(eq(users.id, o.buyerUserId));
  return { ...o.view, buyer: buyer!, refundReason: o.refundReason };
}

/**
 * After refunding in the PayFast dashboard: mark the whole order refunded.
 * Withdraws its seats and the enrolments they were placed in (progress is
 * kept, so buying again picks up where they left off).
 */
export async function markOrderRefunded(
  ctx: ServerCtx,
  actor: AccessContext | null,
  orderId: string,
  reason: string,
): Promise<{ seats: number; enrolments: number }> {
  const admin = await authorize(ctx, actor, ADMIN, "admin.orders.refund");
  const why = reason.trim();
  if (why.length < 3 || why.length > 500) throw new OrderError("Give a short reason (3 to 500 characters).");
  const now = ctx.now();
  const result = await ctx.db.transaction(async (tx) => {
    const [o] = await tx
      .update(orders)
      .set({ status: "refunded", refundedAt: now, refundReason: why })
      .where(and(eq(orders.id, orderId), eq(orders.status, "paid")))
      .returning({ id: orders.id, totalCents: orders.totalCents });
    if (!o) throw new OrderError("Only a paid order can be marked refunded.");
    const lineIds = (await tx.select({ id: orderLines.id }).from(orderLines).where(eq(orderLines.orderId, orderId))).map((l) => l.id);
    const withdrawn = lineIds.length
      ? await tx
          .update(seats)
          .set({ status: "withdrawn", withdrawnAt: now })
          .where(and(inArray(seats.orderLineId, lineIds), sql`${seats.status} <> 'withdrawn'`))
          .returning({ id: seats.id, enrolmentId: seats.enrolmentId })
      : [];
    const enrolmentIds = withdrawn.map((s) => s.enrolmentId).filter((x): x is string => x !== null);
    const stopped = enrolmentIds.length
      ? await tx
          .update(enrolments)
          .set({ status: "withdrawn" })
          .where(and(inArray(enrolments.id, enrolmentIds), eq(enrolments.status, "active")))
          .returning({ id: enrolments.id })
      : [];
    return { totalCents: o.totalCents, seats: withdrawn.length, enrolments: stopped.length };
  });
  await writeAudit(ctx, {
    action: "order.refunded",
    actorId: admin.userId,
    entityType: "order",
    entityId: orderId,
    after: { totalCents: result.totalCents, seats: result.seats, enrolments: result.enrolments },
  });
  return { seats: result.seats, enrolments: result.enrolments };
}

