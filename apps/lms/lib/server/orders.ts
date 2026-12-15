import { and, desc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import {
  type Database,
  enrolments,
  orderLines,
  orderRecipients,
  orders,
  qualifications,
  seats,
  users,
} from "db";
import type { AccessContext } from "@/lib/access";
import { type Person, type PlannedLine, checkPeople, normaliseEmail } from "@/lib/checkout";
import { canBuy, formatPrice } from "@/lib/courseOffer";
import {
  type PaystackConfig,
  type VerifiedPayment,
  PAYSTACK_API,
  initializeBody,
  parsePaymentReference,
  parseVerify,
  parseWebhook,
  paymentReference,
  readPaystackConfig,
  webhookSignatureValid,
  webhookSourceAllowed,
} from "@/lib/paystack";
import { ORG } from "@/lib/tenant";
import { writeAudit } from "./audit";
import { type HeldSeat, startHeldSeats } from "./monthlyGroups";
import { authorize } from "./auth";
import { CLAIM_TTL_MS, retryClaimEmails, sendClaimEmails } from "./claims";
import type { ServerCtx } from "./context";
import { renderEmail, sendEmail } from "./email";
import { type ReceiptDeps, defaultReceiptDeps, issueReceipt, retryReceipts } from "./receipts";
import {
  BUYER,
  LEARNER,
  ORDER_ADMIN as ADMIN,
  asDb,
  orderPath,
  orderReference,
  ownedCourseIds,
} from "./seats";

export { orderPath, orderReference, ownedCourseIds };

/**
 * Buying courses with Paystack Checkout (docs/lms/bundles-and-payments.md;
 * ADR-024, amended 2026-12-14: Paystack replaces PayFast; design.md §14).
 *
 * - Buy creates a pending order; the pay page starts a Paystack transaction
 *   and the browser goes on to Paystack's hosted page.
 * - Paystack's webhook (server to server) is the ONLY trigger for payment.
 *   It is checked by signature, source address and order, then confirmed
 *   with Paystack's verify call (status, amount, currency), then fulfilled in
 *   one transaction keyed on the order, so a repeated webhook never enrols
 *   anyone twice. The return URL never marks an order paid.
 * - A short course enrols the buyer at once; an accredited programme creates
 *   a paid seat that staff complete (QCTO details, cohort). Enrolling the
 *   holder in a cohort of that programme places the seat (trigger, 0038).
 * - Refunds are made in Paystack, then marked here by an SDP admin.
 *
 * Audits hold ids, amounts and counts only: never names, emails or the
 * webhook body (it carries the buyer's details).
 */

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

/** Purchases are on when Paystack is configured (lib/paystack.ts). */
export const purchasesOn = (env: Record<string, string | undefined> = process.env) =>
  readPaystackConfig(env) !== null;

// ---------------------------------------------------------------------------
// Buying
// ---------------------------------------------------------------------------

/**
 * The people on the Who page, checked again on the server. `null` means just
 * the buyer (phase 1 and 2 callers). Throws OrderError with the page's message.
 */
export async function resolvePeople(
  db: Database,
  buyerUserId: string,
  people: readonly Person[] | null,
): Promise<{ buyer: boolean; others: Person[] }> {
  if (people === null) return { buyer: true, others: [] };
  const [me] = await db.select({ email: users.email }).from(users).where(eq(users.id, buyerUserId));
  const checked = checkPeople(people, me?.email ?? "");
  if (!checked.ok) throw new OrderError(checked.message);
  return { buyer: checked.buyer, others: checked.others };
}

/**
 * Buy one course, for yourself and/or others (`people` from the Who page;
 * null = just you). Reuses the buyer's identical pending order (pressing Buy
 * twice never makes two orders). The price is read from the course here;
 * nothing about the amount comes from the browser.
 */
export async function startCourseOrder(
  ctx: ServerCtx,
  actor: AccessContext | null,
  qualificationId: string,
  config: PaystackConfig | null = readPaystackConfig(),
  people: readonly Person[] | null = null,
  receiptCompany: string | null = null,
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

  const who = await resolvePeople(ctx.db, a.userId, people);
  if (who.buyer) {
    const owned = await ownedCourseIds(ctx.db, a.userId, [course.id]);
    if (owned.size) {
      if (people !== null && who.others.length) {
        throw new OrderError("You already have this course: change your own row to the person you're buying for, or remove it.");
      }
      throw buyError((await hasWaitingSeat(ctx.db, a.userId, course.id)) ? "paid" : "enrolled");
    }
  }
  return placeOrder(
    ctx,
    a.userId,
    [{ qualificationId: course.id, title: course.title, unitCents: course.priceCents!, quantity: (who.buyer ? 1 : 0) + who.others.length, buyerIncluded: who.buyer }],
    who.others,
    { receiptCompany },
  );
}

/**
 * What an order bought, for lists and Paystack's item name: each bundle's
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
  /** Places on this line: the buyer (if included) plus one per other person. Default 1. */
  quantity?: number;
  /** Is one of the places the buyer's? Default true. */
  buyerIncluded?: boolean;
  /** Set when the course is bought as part of a bundle. */
  bundle?: { id: string; title: string };
};

/** The optional "Company name for the receipt" from the Who page: tidied, 1 to 200 characters, or null. */
export function cleanCompany(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!v) return null;
  if (v.length > 200) throw new OrderError("Use 200 characters or fewer for the company name.");
  return v;
}

/** A planned line (lib/checkout.ts) as an order line. */
export const toOrderLine = (l: PlannedLine, bundle?: { id: string; title: string }): NewOrderLine => ({
  qualificationId: l.id,
  title: l.title,
  unitCents: l.unitCents,
  quantity: l.quantity,
  buyerIncluded: l.buyerIncluded,
  bundle,
});

type LineKeyParts = { qualificationId: string; unitCents: number; bundleId: string | null; quantity: number; buyerIncluded: boolean };
const lineKey = (l: LineKeyParts) => `${l.qualificationId}:${l.unitCents}:${l.bundleId ?? ""}:${l.quantity}:${l.buyerIncluded}`;
const peopleKey = (people: readonly Person[]) =>
  people.map((p) => `${normaliseEmail(p.email)}\u0000${p.name}`).sort().join("\u0001");

/**
 * Create a pending order, or return the buyer's pending order from the last
 * 24 hours with exactly the same lines and prices (pressing Buy twice never
 * makes two orders). Prices come from the caller, which read them from the
 * database; nothing about the amount comes from the browser.
 */
export async function placeOrder(
  ctx: ServerCtx,
  buyerUserId: string,
  newLines: NewOrderLine[],
  others: readonly Person[] = [],
  opts: { receiptCompany?: string | null } = {},
): Promise<{ orderId: string; reused: boolean }> {
  const receiptCompany = cleanCompany(opts.receiptCompany);
  const lines = newLines.map((l) => ({ ...l, quantity: l.quantity ?? 1, buyerIncluded: l.buyerIncluded ?? true, bundleId: l.bundle?.id ?? null }));
  const totalCents = lines.reduce((t, l) => t + l.unitCents * l.quantity, 0);
  if (lines.length === 0 || totalCents <= 0) throw buyError("unavailable");
  for (const l of lines) {
    if (l.quantity !== (l.buyerIncluded ? 1 : 0) + others.length) throw new OrderError("The order doesn't add up: start again.");
  }
  const want = `${lines.map(lineKey).sort().join("|")}#${peopleKey(others)}#${receiptCompany ?? ""}`;

  const since = new Date(ctx.now().getTime() - ORDER_EXPIRY_MS);
  const candidates = await ctx.db
    .select({ id: orders.id, company: orders.receiptCompany })
    .from(orders)
    .where(and(eq(orders.buyerUserId, buyerUserId), eq(orders.status, "pending"), eq(orders.totalCents, totalCents), gt(orders.createdAt, since)))
    .orderBy(desc(orders.createdAt))
    .limit(20);
  if (candidates.length) {
    const ids = candidates.map((c) => c.id);
    const existing = await ctx.db
      .select({
        orderId: orderLines.orderId,
        qualificationId: orderLines.qualificationId,
        unitCents: orderLines.unitCents,
        bundleId: orderLines.bundleId,
        quantity: orderLines.quantity,
        buyerIncluded: orderLines.buyerIncluded,
      })
      .from(orderLines)
      .where(inArray(orderLines.orderId, ids));
    const people = await ctx.db
      .select({ orderId: orderRecipients.orderId, name: orderRecipients.name, email: orderRecipients.email })
      .from(orderRecipients)
      .where(inArray(orderRecipients.orderId, ids));
    for (const c of candidates) {
      const got = `${existing.filter((l) => l.orderId === c.id).map(lineKey).sort().join("|")}#${peopleKey(people.filter((p) => p.orderId === c.id))}#${c.company ?? ""}`;
      if (got === want) return { orderId: c.id, reused: true };
    }
  }

  const orderId = await ctx.db.transaction(async (tx) => {
    const [order] = await tx.insert(orders).values({ buyerUserId, totalCents, receiptCompany }).returning({ id: orders.id });
    await tx.insert(orderLines).values(
      lines.map((l) => ({
        orderId: order!.id,
        kind: l.bundle ? ("bundle" as const) : ("course" as const),
        qualificationId: l.qualificationId,
        quantity: l.quantity,
        buyerIncluded: l.buyerIncluded,
        unitCents: l.unitCents,
        title: l.title.slice(0, 300),
        bundleId: l.bundleId,
        bundleTitle: l.bundle?.title.slice(0, 300) ?? null,
      })),
    );
    if (others.length) {
      await tx.insert(orderRecipients).values(
        others.map((p, i) => ({ orderId: order!.id, name: p.name, email: normaliseEmail(p.email), sortOrder: i })),
      );
    }
    return order!.id;
  });
  await writeAudit(ctx, {
    action: "order.created",
    actorId: buyerUserId,
    entityType: "order",
    entityId: orderId,
    after: { courses: lines.length, bundleId: lines[0]?.bundleId ?? null, people: others.length, totalCents },
  });
  return { orderId, reused: false };
}

/** Starts one Paystack transaction; returns its hosted page. Throws when Paystack can't be reached. */
export type InitializePayment = (config: PaystackConfig, body: ReturnType<typeof initializeBody>) => Promise<string>;

export const paystackInitialize: InitializePayment = async (config, body) => {
  const res = await fetch(`${PAYSTACK_API}/transaction/initialize`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.secretKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Paystack initialize returned HTTP ${res.status}`);
  const json = (await res.json()) as { status?: unknown; data?: { authorization_url?: unknown } };
  const url = json.data?.authorization_url;
  if (json.status !== true || typeof url !== "string" || !url.startsWith("https://")) {
    throw new Error("Paystack initialize returned no checkout URL");
  }
  return url;
};

/**
 * Where the buyer pays: a new Paystack transaction for their own pending
 * order, started from the order as stored (amount and email are never taken
 * from the browser). Each call is a new payment reference, because Paystack
 * refuses one it has seen. Null when there is nothing to pay.
 */
export async function startPayment(
  ctx: ServerCtx,
  actor: AccessContext | null,
  orderId: string,
  config: PaystackConfig | null = readPaystackConfig(),
  initialize: InitializePayment = paystackInitialize,
): Promise<{ url: string } | null> {
  const a = await authorize(ctx, actor, BUYER, "order.checkout");
  if (!config) return null;
  const [row] = await ctx.db
    .select({ number: orders.number, status: orders.status, totalCents: orders.totalCents, email: users.email })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.buyerUserId))
    .where(and(eq(orders.id, orderId), eq(orders.buyerUserId, a.userId)));
  if (!row || row.status !== "pending") return null;
  const base = ctx.config.appUrl;
  const ref = orderReference(row.number);
  const url = await initialize(
    config,
    initializeBody({
      email: row.email,
      reference: paymentReference(ref),
      amountCents: row.totalCents,
      callbackUrl: `${base}${orderPath(orderId)}`,
      cancelUrl: `${base}${orderPath(orderId)}/cancel`,
      orderId,
      itemName: (await orderItems(ctx.db, orderId)) || ref,
    }),
  );
  return { url };
}

/** The buyer came back through Paystack's cancel link: an unpaid order is cancelled. */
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
  seats: { id: string; status: SeatStatus; enrolmentId: string | null; recipientId: string | null; userId: string | null }[];
};

/** A place as the buyer sees it (design.md §14, 2026-12-13, phase 3). */
export type PlaceStatus = "waiting" | "expired" | "claimed" | "returned" | "withdrawn";

export type PersonPlace = { seatId: string; qualificationId: string; title: string; status: PlaceStatus };

/** Someone the buyer bought for, and their places on this order. */
export type PersonView = {
  recipientId: string;
  name: string;
  email: string;
  emailSentAt: Date | null;
  linkExpiresAt: Date | null;
  claimedAt: Date | null;
  /** Set when an SDP admin moved a place to them (admin page only). */
  moveReason: string | null;
  places: PersonPlace[];
  /** Waiting, not claimed: send a fresh link. */
  canResend: boolean;
  /** Has unclaimed places: give them to someone else. */
  canGive: boolean;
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
  /** The payment's reference in Paystack (older orders: PayFast's payment id). */
  paymentReference: string | null;
  /** GRIT Hub's receipt from PIM, once issued (phase 4). */
  receipt: { number: string; url: string } | null;
  lines: OrderLineView[];
  /** The places the buyer holds themselves on this order. */
  myPlaces: { seatId: string; qualificationId: string; title: string; status: SeatStatus; userId: string | null }[];
  /** Everyone else the buyer bought for (empty for an order just for themselves). */
  people: PersonView[];
};

/** Receipt details for SDP admins only. */
export type ReceiptAdmin = { company: string | null; error: string | null; attempts: number; lastAttemptAt: Date | null };

export function placeStatus(
  seat: { status: SeatStatus },
  person: { claimedAt: Date | null; tokenExpiresAt: Date | null },
  now: Date,
): PlaceStatus {
  if (seat.status === "withdrawn") return "withdrawn";
  if (seat.status !== "unclaimed") return "claimed";
  if (person.claimedAt) return "returned";
  if (person.tokenExpiresAt && person.tokenExpiresAt <= now) return "expired";
  return "waiting";
}

async function loadOrder(
  db: Database,
  where: ReturnType<typeof and>,
  now: Date,
): Promise<{ view: OrderView; buyerUserId: string; refundReason: string | null; receiptAdmin: ReceiptAdmin } | null> {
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
      paystackReference: orders.paystackReference,
      payfastPaymentId: orders.payfastPaymentId,
      buyerUserId: orders.buyerUserId,
      receiptNumber: orders.receiptNumber,
      receiptUrl: orders.receiptUrl,
      receiptCompany: orders.receiptCompany,
      receiptError: orders.receiptError,
      receiptAttempts: orders.receiptAttempts,
      receiptLastAttemptAt: orders.receiptLastAttemptAt,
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
        .select({
          id: seats.id,
          lineId: seats.orderLineId,
          status: seats.status,
          enrolmentId: seats.enrolmentId,
          recipientId: seats.recipientId,
          userId: seats.userId,
        })
        .from(seats)
        .where(inArray(seats.orderLineId, lines.map((l) => l.id)))
        .orderBy(seats.createdAt)
    : [];
  const recipients = await db
    .select({
      id: orderRecipients.id,
      name: orderRecipients.name,
      email: orderRecipients.email,
      emailSentAt: orderRecipients.emailSentAt,
      tokenExpiresAt: orderRecipients.tokenExpiresAt,
      claimedAt: orderRecipients.claimedAt,
      replacedAt: orderRecipients.replacedAt,
      moveReason: orderRecipients.moveReason,
    })
    .from(orderRecipients)
    .where(eq(orderRecipients.orderId, o.id))
    .orderBy(orderRecipients.sortOrder, orderRecipients.createdAt);
  const lineById = new Map(lines.map((l) => [l.id, l]));
  const paidNow = o.status === "paid";
  const people: PersonView[] = [];
  for (const r of recipients) {
    const theirs = seatRows.filter((st) => st.recipientId === r.id);
    if (theirs.length === 0) continue; // replaced before claiming anything
    const places = theirs.map((st) => {
      const line = lineById.get(st.lineId)!;
      return { seatId: st.id, qualificationId: line.qualificationId, title: line.title, status: placeStatus(st, r, now) };
    });
    const open = places.some((pl) => pl.status === "waiting" || pl.status === "expired" || pl.status === "returned");
    people.push({
      recipientId: r.id,
      name: r.name,
      email: r.email,
      emailSentAt: r.emailSentAt,
      linkExpiresAt: r.tokenExpiresAt,
      claimedAt: r.claimedAt,
      moveReason: r.moveReason,
      places,
      canResend: paidNow && open && !r.claimedAt && !r.replacedAt,
      canGive: paidNow && open,
    });
  }
  const myPlaces = seatRows
    .filter((st) => st.recipientId === null)
    .map((st) => {
      const line = lineById.get(st.lineId)!;
      return { seatId: st.id, qualificationId: line.qualificationId, title: line.title, status: st.status, userId: st.userId };
    });
  return {
    buyerUserId: o.buyerUserId,
    refundReason: o.refundReason,
    receiptAdmin: { company: o.receiptCompany, error: o.receiptError, attempts: o.receiptAttempts, lastAttemptAt: o.receiptLastAttemptAt },
    view: {
      id: o.id,
      reference: orderReference(o.number),
      status: o.status,
      totalCents: o.totalCents,
      createdAt: o.createdAt,
      paidAt: o.paidAt,
      cancelledAt: o.cancelledAt,
      refundedAt: o.refundedAt,
      paymentReference: o.paystackReference ?? o.payfastPaymentId,
      receipt: o.receiptNumber && o.receiptUrl ? { number: o.receiptNumber, url: o.receiptUrl } : null,
      lines: lines.map(({ id, ...l }) => ({
        ...l,
        seats: seatRows
          .filter((s) => s.lineId === id)
          .map((s) => ({ id: s.id, status: s.status, enrolmentId: s.enrolmentId, recipientId: s.recipientId, userId: s.userId })),
      })),
      myPlaces,
      people,
    },
  };
}

/** The buyer's own order (/orders/<id>). Null for anyone else's. */
export async function getOwnOrder(ctx: ServerCtx, actor: AccessContext | null, orderId: string): Promise<OrderView | null> {
  const a = await authorize(ctx, actor, BUYER, "order.view");
  const o = await loadOrder(ctx.db, and(eq(orders.id, orderId), eq(orders.buyerUserId, a.userId)), ctx.now());
  if (!o) return null;
  // The admin's reason for moving a place is for staff only.
  return { ...o.view, people: o.view.people.map((p) => ({ ...p, moveReason: null })) };
}

export type OrderSummary = {
  id: string;
  reference: string;
  status: OrderStatus;
  totalCents: number;
  createdAt: Date;
  items: string;
  receiptNumber: string | null;
  receiptUrl: string | null;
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
      receiptNumber: orders.receiptNumber,
      receiptUrl: orders.receiptUrl,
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
// Paystack webhook
// ---------------------------------------------------------------------------

export type WebhookDeps = {
  config: PaystackConfig | null;
  /** Is this client address one of Paystack's? */
  sourceAllowed: (ip: string | null) => boolean | Promise<boolean>;
  /** Paystack's own record of the payment (GET /transaction/verify). Throws when unreachable. */
  verify: (config: PaystackConfig, reference: string) => Promise<VerifiedPayment | null>;
  /** PIM receipts (phase 4). Absent: the daily job issues the receipt later. */
  receipts?: ReceiptDeps | null;
};

export type WebhookResult =
  | { http: 200; outcome: "paid" | "duplicate" | "ignored" }
  | { http: 400; outcome: "rejected"; reason: string }
  | { http: 500; outcome: "error" };

export async function paystackVerify(config: PaystackConfig, reference: string): Promise<VerifiedPayment | null> {
  const res = await fetch(`${PAYSTACK_API}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${config.secretKey}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`Paystack verify returned HTTP ${res.status}`);
  return parseVerify(await res.json());
}

export const defaultWebhookDeps = (): WebhookDeps => ({
  config: readPaystackConfig(),
  sourceAllowed: webhookSourceAllowed,
  verify: paystackVerify,
  receipts: defaultReceiptDeps(),
});

/**
 * Handle one Paystack webhook. Only charge.success does anything; other
 * events answer 200 and are ignored (an abandoned or failed payment leaves
 * the order pending until the buyer cancels or the daily job expires it).
 * Rejections answer 400 and are audited with a reason code (never the body).
 * A transient failure answers 500 so Paystack retries.
 */
export async function handlePaystackWebhook(
  ctx: ServerCtx,
  body: string,
  signature: string | null,
  ip: string | null,
  deps: WebhookDeps,
): Promise<WebhookResult> {
  const reject = async (reason: string, orderId: string | null = null): Promise<WebhookResult> => {
    await writeAudit(ctx, { action: "order.payment.rejected", entityType: "order", entityId: orderId, after: { reason } });
    return { http: 400, outcome: "rejected", reason };
  };
  const { config } = deps;
  if (!config) return reject("purchases_off");
  if (body.length > 100_000) return reject("too_large");
  if (!webhookSignatureValid(body, signature, config.secretKey)) return reject("signature");
  if (!(await deps.sourceAllowed(ip))) return reject("source");
  const event = parseWebhook(body);
  if (!event) return reject("body");
  if (event.event !== "charge.success") return { http: 200, outcome: "ignored" };

  const reference = event.reference ?? "";
  // The Paystack account also takes the website's co-working bookings
  // (apps/web, its grithub-bookings Payment Page), and Paystack sends every
  // webhook to this one URL: a payment that isn't an LMS order is answered
  // 200 and left alone, so Paystack doesn't retry it.
  if (!reference.startsWith(`${ORG.orderPrefix}-`)) return { http: 200, outcome: "ignored" };
  const number = parsePaymentReference(ORG.orderPrefix, reference);
  if (number === null) return reject("reference");
  const [order] = await ctx.db
    .select({ id: orders.id, totalCents: orders.totalCents, currency: orders.currency })
    .from(orders)
    .where(eq(orders.number, number));
  if (!order) return reject("unknown_order");

  let payment: VerifiedPayment | null;
  try {
    payment = await deps.verify(config, reference);
  } catch (e) {
    console.error(`[paystack] verify failed: ${(e as Error).message}`);
    return { http: 500, outcome: "error" };
  }
  if (!payment || payment.reference !== reference || payment.status !== "success") return reject("not_valid", order.id);
  if (payment.amountCents !== order.totalCents || payment.currency !== order.currency) return reject("amount", order.id);

  const result = await fulfilOrder(ctx, order.id, reference);
  if (result === "paid") {
    // The receipt first, so the one confirmation email can link to it.
    if (deps.receipts) await issueReceipt(ctx, order.id, deps.receipts).catch(() => undefined);
    await sendOrderConfirmation(ctx, order.id).catch(() => undefined);
    await sendClaimEmails(ctx, order.id).catch(() => undefined);
  }
  return { http: 200, outcome: result === "paid" ? "paid" : "duplicate" };
}

/**
 * Mark the order paid and fulfil it, once. A late payment on a cancelled or
 * failed order is still accepted (money was taken). Returns "duplicate" when
 * the order was already paid (a repeated webhook, or a second payment).
 */
export async function fulfilOrder(ctx: ServerCtx, orderId: string, reference: string): Promise<"paid" | "duplicate"> {
  const now = ctx.now();
  const outcome = await ctx.db.transaction(async (tx) => {
    const [paid] = await tx
      .update(orders)
      .set({ status: "paid", paidAt: now, paystackReference: reference, cancelledAt: null })
      .where(and(eq(orders.id, orderId), inArray(orders.status, ["pending", "failed", "cancelled"])))
      .returning({ id: orders.id, buyerUserId: orders.buyerUserId, totalCents: orders.totalCents });
    if (!paid) return { kind: "duplicate" as const };

    const lines = await tx
      .select({
        id: orderLines.id,
        qualificationId: orderLines.qualificationId,
        quantity: orderLines.quantity,
        buyerIncluded: orderLines.buyerIncluded,
        kind: qualifications.kind,
        bundleId: orderLines.bundleId,
      })
      .from(orderLines)
      .innerJoin(qualifications, eq(qualifications.id, orderLines.qualificationId))
      .where(eq(orderLines.orderId, orderId));
    const people = await tx
      .select({ id: orderRecipients.id })
      .from(orderRecipients)
      .where(and(eq(orderRecipients.orderId, orderId), isNull(orderRecipients.replacedAt)))
      .orderBy(orderRecipients.sortOrder);
    let seatCount = 0;
    const held: HeldSeat[] = [];
    for (const line of lines) {
      // The buyer's own place: claimed at once (a short course enrols them;
      // a course with monthly groups joins the next group, ADR-025).
      if (line.buyerIncluded) {
        const [seat] = await tx
          .insert(seats)
          .values({ orderLineId: line.id, qualificationId: line.qualificationId, userId: paid.buyerUserId })
          .returning({ id: seats.id });
        seatCount++;
        held.push({ seatId: seat!.id, qualificationId: line.qualificationId, kind: line.kind, bundleId: line.bundleId });
      }
      // Everyone else's: unclaimed until they claim it from their email.
      // (Older lines without recipients keep their quantity for the buyer.)
      const forOthers = line.quantity - (line.buyerIncluded ? 1 : 0);
      for (let i = 0; i < forOthers; i++) {
        const recipientId = people[i]?.id ?? null;
        await tx.insert(seats).values(
          recipientId
            ? { orderLineId: line.id, qualificationId: line.qualificationId, status: "unclaimed", userId: null, recipientId }
            : { orderLineId: line.id, qualificationId: line.qualificationId, userId: paid.buyerUserId },
        );
        seatCount++;
      }
    }
    const enrolled = await startHeldSeats(asDb(tx), paid.buyerUserId, held, now);
    const auditCtx = { db: asDb(tx), ipHash: null };
    for (const enrolmentId of enrolled) {
      await writeAudit(auditCtx, { action: "learner.enrolled", actorId: paid.buyerUserId, entityType: "enrolment", entityId: enrolmentId, after: { orderId } });
    }
    await writeAudit(auditCtx, {
      action: "order.paid",
      entityType: "order",
      entityId: orderId,
      after: { totalCents: paid.totalCents, seats: seatCount, enrolments: enrolled.length, people: people.length },
    });
    return { kind: "paid" as const };
  });
  if (outcome.kind === "duplicate") {
    // A second, different payment for the same order needs a person to refund it.
    const [o] = await ctx.db.select({ ref: orders.paystackReference }).from(orders).where(eq(orders.id, orderId));
    if (o?.ref && o.ref !== reference) {
      await writeAudit(ctx, { action: "order.payment.repeat", entityType: "order", entityId: orderId, after: { reason: "second_payment" } });
    }
  }
  return outcome.kind;
}

/** The order confirmation email. Sets confirmation_sent_at; the daily job retries failures. */
export async function sendOrderConfirmation(ctx: Pick<ServerCtx, "db" | "config" | "now">, orderId: string): Promise<boolean> {
  const [o] = await ctx.db
    .select({
      number: orders.number,
      status: orders.status,
      totalCents: orders.totalCents,
      sentAt: orders.confirmationSentAt,
      email: users.email,
      receiptNumber: orders.receiptNumber,
      receiptUrl: orders.receiptUrl,
    })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.buyerUserId))
    .where(eq(orders.id, orderId));
  if (!o || o.status !== "paid" || o.sentAt) return false;
  const lines = await ctx.db
    .select({ title: orderLines.title, kind: qualifications.kind, buyerIncluded: orderLines.buyerIncluded })
    .from(orderLines)
    .innerJoin(qualifications, eq(qualifications.id, orderLines.qualificationId))
    .where(eq(orderLines.orderId, orderId));
  const [{ people } = { people: 0 }] = await ctx.db
    .select({ people: sql<number>`count(*)::int` })
    .from(orderRecipients)
    .where(and(eq(orderRecipients.orderId, orderId), isNull(orderRecipients.replacedAt)));
  const mine = lines.filter((l) => l.buyerIncluded);
  const ref = orderReference(o.number);
  const subject = `Order ${ref} confirmed`;
  const link = `${ctx.config.appUrl}${orderPath(orderId)}`;
  const body = [
    `We've received your payment of ${formatPrice(o.totalCents)} for ${await orderItems(ctx.db, orderId)}.`,
    `Order number: ${ref}.`,
    mine.some((l) => l.kind === "short_course") ? "Your course is ready: open it from Learn." : "",
    mine.some((l) => l.kind === "accredited") ? "We'll be in touch to complete your registration." : "",
    people
      ? `We've emailed ${people === 1 ? "the person" : `the ${people} people`} you bought for a link to claim their place (it works for ${Math.round(CLAIM_TTL_MS / 86_400_000)} days). See who has claimed theirs on your order.`
      : "",
  ].filter(Boolean);
  try {
    const links = o.receiptUrl ? [{ label: `View your receipt (${o.receiptNumber})`, href: o.receiptUrl }] : [];
    await sendEmail({ to: o.email, subject, link, ...renderEmail({ subject, heading: "Thank you for your order", lines: body, links, link, cta: "View your order" }) });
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

export async function runOrderHousekeeping(
  ctx: ServerCtx,
  receipts: ReceiptDeps | null = null,
): Promise<{ expired: number; confirmations: number; claimEmails: number; receipts: number }> {
  const cutoff = new Date(ctx.now().getTime() - ORDER_EXPIRY_MS);
  const expired = await ctx.db
    .update(orders)
    .set({ status: "cancelled", cancelledAt: ctx.now() })
    .where(and(eq(orders.status, "pending"), lt(orders.createdAt, cutoff)))
    .returning({ id: orders.id });
  if (expired.length) {
    await writeAudit(ctx, { action: "order.expired", entityType: "order", after: { count: expired.length } });
  }
  // Receipts before confirmations, so a retried confirmation can link to one.
  const receiptCount = receipts ? await retryReceipts(ctx, receipts) : 0;
  const unsent = await ctx.db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, "paid"), isNull(orders.confirmationSentAt)))
    .limit(25);
  let confirmations = 0;
  for (const o of unsent) if (await sendOrderConfirmation(ctx, o.id)) confirmations++;
  const claimEmails = await retryClaimEmails(ctx);
  return { expired: expired.length, confirmations, claimEmails, receipts: receiptCount };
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
      receiptNumber: orders.receiptNumber,
      receiptUrl: orders.receiptUrl,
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
    // A bundle course waiting for the one before it starts by itself (ADR-025): not staff's job.
    .where(and(eq(seats.status, "claimed"), eq(orders.status, "paid"), isNull(seats.waitsForSeatId)))
    .orderBy(orders.paidAt)
    .limit(500);
  return rows.map(({ number, ...r }) => ({ ...r, reference: orderReference(number) }));
}

export type AdminOrderView = OrderView & {
  buyer: { id: string; name: string; email: string };
  refundReason: string | null;
  receiptAdmin: ReceiptAdmin;
};

export async function getOrderForAdmin(ctx: ServerCtx, actor: AccessContext | null, orderId: string): Promise<AdminOrderView | null> {
  await authorize(ctx, actor, ADMIN, "admin.orders.view");
  const o = await loadOrder(ctx.db, eq(orders.id, orderId), ctx.now());
  if (!o) return null;
  const [buyer] = await ctx.db
    .select({ id: users.id, name: users.displayName, email: users.email })
    .from(users)
    .where(eq(users.id, o.buyerUserId));
  return { ...o.view, buyer: buyer!, refundReason: o.refundReason, receiptAdmin: o.receiptAdmin };
}

/**
 * After refunding in the Paystack dashboard: mark the whole order refunded.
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

