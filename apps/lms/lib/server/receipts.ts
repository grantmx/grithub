import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { orderLines, orders, qualifications, users } from "db";
import type { AccessContext } from "@/lib/access";
import {
  type IssuedReceipt,
  type PimConfig,
  buildReceiptPayload,
  readPimConfig,
  readReceiptResponse,
  receiptErrorCode,
  receiptIdempotencyKey,
  receiptsUrl,
} from "@/lib/pim";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { ORDER_ADMIN, orderReference } from "./seats";

/**
 * GRIT Hub's receipts from Please Invoice Me (phase 4 of
 * docs/lms/bundles-and-payments.md; design.md §14, 2026-12-13).
 *
 * - Tried right after payment (before the order confirmation, which links to
 *   it), then by the daily job, and by Try again on Admin → Orders.
 * - Orders paid before phase 4 get theirs from the daily job, unemailed.
 * - The idempotency key is the order id: a retry returns the same receipt.
 *   If the body changed meanwhile (e.g. the buyer's name), PIM answers 409
 *   and the original is fetched by its key.
 * - Nothing personal is logged or audited: error codes, ids and numbers only.
 */

type ReceiptCtx = Pick<ServerCtx, "db" | "now" | "ipHash">;

export type ReceiptDeps = { config: PimConfig | null; fetch: typeof fetch; timeoutMs?: number };

export const defaultReceiptDeps = (): ReceiptDeps => ({ config: readPimConfig(), fetch: globalThis.fetch });

export type ReceiptOutcome =
  | { issued: true; number: string; url: string; already: boolean }
  | { issued: false; error: string };

async function call(deps: ReceiptDeps, init: RequestInit & { url: string }): Promise<{ status: number; body: unknown } | null> {
  const { url, ...rest } = init;
  try {
    const res = await deps.fetch(url, {
      ...rest,
      headers: { Authorization: `Bearer ${deps.config!.apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
      signal: AbortSignal.timeout(deps.timeoutMs ?? 10_000),
    });
    const body: unknown = await res.json().catch(() => null);
    return { status: res.status, body };
  } catch {
    return null;
  }
}

function logWarnings(orderId: string, body: unknown) {
  const warnings = (body as { warnings?: unknown } | null)?.warnings;
  if (!Array.isArray(warnings)) return;
  for (const w of warnings) {
    const code = (w as { code?: unknown })?.code;
    if (typeof code === "string") console.warn(`[receipts] PIM warning for order ${orderId}: ${code.slice(0, 40)}`);
  }
}

/** Issue the receipt for one paid order, once. Safe to call again at any time. */
export async function issueReceipt(ctx: ReceiptCtx, orderId: string, deps: ReceiptDeps): Promise<ReceiptOutcome> {
  const [o] = await ctx.db
    .select({
      number: orders.number,
      status: orders.status,
      paidAt: orders.paidAt,
      pf: sql<string | null>`coalesce(${orders.payfastPaymentId}, ${orders.paystackReference})`,
      company: orders.receiptCompany,
      receiptNumber: orders.receiptNumber,
      receiptUrl: orders.receiptUrl,
      name: users.displayName,
      email: users.email,
    })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.buyerUserId))
    .where(eq(orders.id, orderId));
  if (!o) return { issued: false, error: "not_found" };
  if (o.receiptNumber && o.receiptUrl) return { issued: true, number: o.receiptNumber, url: o.receiptUrl, already: true };
  if (o.status !== "paid" || !o.paidAt || !o.pf) return { issued: false, error: "not_paid" };

  const fail = async (error: string, countAttempt = true): Promise<ReceiptOutcome> => {
    await ctx.db
      .update(orders)
      .set({
        receiptError: error.slice(0, 60),
        receiptLastAttemptAt: ctx.now(),
        ...(countAttempt ? { receiptAttempts: sql`${orders.receiptAttempts} + 1` } : {}),
      })
      .where(and(eq(orders.id, orderId), isNull(orders.receiptNumber)));
    if (countAttempt) {
      await writeAudit(ctx, { action: "order.receipt.failed", entityType: "order", entityId: orderId, after: { code: error } });
    }
    return { issued: false, error };
  };
  if (!deps.config) return fail("not_configured", false);

  const lines = await ctx.db
    .select({
      title: orderLines.title,
      kind: qualifications.kind,
      bundleTitle: orderLines.bundleTitle,
      quantity: orderLines.quantity,
      unitCents: orderLines.unitCents,
    })
    .from(orderLines)
    .innerJoin(qualifications, eq(qualifications.id, orderLines.qualificationId))
    .where(eq(orderLines.orderId, orderId))
    .orderBy(asc(orderLines.createdAt));
  const payload = buildReceiptPayload({
    orderId,
    reference: orderReference(o.number),
    paidAt: o.paidAt,
    paymentReference: o.pf,
    payer: { name: o.name, email: o.email, companyName: o.company },
    lines,
  });

  let res = await call(deps, { url: receiptsUrl(deps.config), method: "POST", body: JSON.stringify(payload) });
  if (res?.status === 409 && receiptErrorCode(409, res.body) === "idempotency_conflict") {
    // Made earlier with different details (e.g. the buyer renamed): fetch that one.
    const key = encodeURIComponent(receiptIdempotencyKey(orderId));
    res = await call(deps, { url: `${receiptsUrl(deps.config)}?idempotencyKey=${key}`, method: "GET" });
  }
  if (!res) return fail("unreachable");
  if (res.status !== 200 && res.status !== 201) return fail(receiptErrorCode(res.status, res.body));
  const receipt: IssuedReceipt | null = readReceiptResponse(res.body);
  if (!receipt) return fail("bad_response");
  logWarnings(orderId, res.body);

  const [saved] = await ctx.db
    .update(orders)
    .set({
      pimReceiptId: receipt.id,
      receiptNumber: receipt.number,
      receiptUrl: receipt.url,
      receiptIssuedAt: ctx.now(),
      receiptError: null,
      receiptLastAttemptAt: ctx.now(),
      receiptAttempts: sql`${orders.receiptAttempts} + 1`,
    })
    .where(and(eq(orders.id, orderId), isNull(orders.receiptNumber)))
    .returning({ number: orders.receiptNumber });
  if (saved) {
    await writeAudit(ctx, { action: "order.receipt.issued", entityType: "order", entityId: orderId, after: { receiptNumber: receipt.number } });
  }
  return { issued: true, number: receipt.number, url: receipt.url, already: !saved };
}

/**
 * Daily job: receipts for paid orders that don't have one yet, oldest first
 * (including orders paid before phase 4). Nobody is emailed.
 */
export async function retryReceipts(ctx: ReceiptCtx, deps: ReceiptDeps, limit = 25): Promise<number> {
  if (!deps.config) return 0;
  const waiting = await ctx.db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, "paid"), isNull(orders.receiptNumber)))
    .orderBy(asc(orders.paidAt))
    .limit(limit);
  let issued = 0;
  for (const o of waiting) if ((await issueReceipt(ctx, o.id, deps)).issued) issued++;
  return issued;
}

export type StuckReceipt = {
  orderId: string;
  reference: string;
  buyerName: string;
  paidAt: Date | null;
  attempts: number;
  error: string | null;
  lastAttemptAt: Date | null;
};

/** Admin → Orders: "Receipts not issued" (paid orders without a receipt, oldest first). */
export async function listStuckReceipts(ctx: ServerCtx, actor: AccessContext | null): Promise<StuckReceipt[]> {
  await authorize(ctx, actor, ORDER_ADMIN, "admin.orders.receipts");
  const rows = await ctx.db
    .select({
      orderId: orders.id,
      number: orders.number,
      buyerName: users.displayName,
      paidAt: orders.paidAt,
      attempts: orders.receiptAttempts,
      error: orders.receiptError,
      lastAttemptAt: orders.receiptLastAttemptAt,
    })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.buyerUserId))
    .where(and(eq(orders.status, "paid"), isNull(orders.receiptNumber)))
    .orderBy(asc(orders.paidAt))
    .limit(500);
  return rows.map(({ number, ...r }) => ({ ...r, reference: orderReference(number) }));
}

/** Try again on the admin order page. */
export async function retryReceiptForAdmin(
  ctx: ServerCtx,
  actor: AccessContext | null,
  orderId: string,
  deps: ReceiptDeps = defaultReceiptDeps(),
): Promise<ReceiptOutcome> {
  const admin = await authorize(ctx, actor, ORDER_ADMIN, "admin.orders.receipt_retry");
  const outcome = await issueReceipt(ctx, orderId, deps);
  await writeAudit(ctx, {
    action: "admin.order.receipt_retried",
    actorId: admin.userId,
    entityType: "order",
    entityId: orderId,
    after: outcome.issued ? { issued: true } : { issued: false, code: outcome.error },
  });
  return outcome;
}
