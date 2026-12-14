import { eq } from "drizzle-orm";
import { type Database, orders } from "db";
import { type PaystackConfig, type VerifiedPayment, paymentReference, webhookSignature } from "@/lib/paystack";
import type { ReceiptDeps } from "@/lib/server/receipts";
import { type WebhookDeps, type WebhookResult, handlePaystackWebhook, orderReference } from "@/lib/server/orders";
import { makeCtx } from "./helpers";

/**
 * A stand-in for Paystack in tests. The key is made up and is not Paystack's;
 * webhooks are built and signed here, and the verify call answers from what
 * the fake "charged" (no network).
 */
export const CONFIG: PaystackConfig = { mode: "test", secretKey: "sk_test_fake_key_for_tests_only" };
export const PAYSTACK_IP = "52.31.139.75";

/** What the fake verify call reports, by payment reference. */
const charged = new Map<string, VerifiedPayment>();

export function fakeDeps(over: Partial<WebhookDeps> = {}): WebhookDeps {
  return {
    config: CONFIG,
    sourceAllowed: (ip) => ip === PAYSTACK_IP,
    verify: async (_config, reference) => charged.get(reference) ?? null,
    ...over,
  };
}

export type FakeWebhook = { body: string; signature: string; reference: string };

/**
 * A charge.success webhook for an order, as Paystack sends it (with made-up
 * customer details the LMS must ignore). The fake verify call then reports
 * the payment with `charge` (default: the order's total, ZAR, success).
 */
export async function webhookFor(
  db: Database,
  orderId: string,
  opts: { reference?: string; event?: string; charge?: Partial<VerifiedPayment>; secretKey?: string } = {},
): Promise<FakeWebhook> {
  const [o] = await db.select({ number: orders.number, totalCents: orders.totalCents }).from(orders).where(eq(orders.id, orderId));
  const reference = opts.reference ?? paymentReference(orderReference(o!.number));
  charged.set(reference, { status: "success", reference, amountCents: o!.totalCents, currency: "ZAR", ...opts.charge });
  const body = JSON.stringify({
    event: opts.event ?? "charge.success",
    data: {
      id: Math.floor(Math.random() * 1e9),
      status: "success",
      reference,
      amount: o!.totalCents,
      currency: "ZAR",
      customer: { email: "buyer@example.invalid", first_name: "Fake", last_name: "Buyer" },
      metadata: { order_id: orderId },
    },
  });
  return { body, reference, signature: webhookSignature(body, opts.secretKey ?? CONFIG.secretKey) };
}

export function send(db: Database, w: FakeWebhook, deps: WebhookDeps = fakeDeps(), ip: string | null = PAYSTACK_IP): Promise<WebhookResult> {
  return handlePaystackWebhook(makeCtx(db), w.body, w.signature, ip, deps);
}

/** Pay an order the way Paystack does: one signed charge.success webhook. */
export async function payOrder(db: Database, orderId: string, receipts: ReceiptDeps | null = null): Promise<WebhookResult> {
  return send(db, await webhookFor(db, orderId), fakeDeps({ receipts }));
}
