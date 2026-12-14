import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

/**
 * Paystack Checkout (redirect) and webhook checks (docs/lms/bundles-and-payments.md,
 * ADR-024, amended 2026-12-14: Paystack replaces PayFast). Pure: no network,
 * no database. lib/server/orders.ts makes the initialize and verify calls and
 * handles the webhook. No card data ever reaches the LMS: Paystack hosts the
 * payment page.
 */

export type PaystackMode = "test" | "live";

export type PaystackConfig = {
  mode: PaystackMode;
  /** sk_test_… or sk_live_…: authorises API calls and keys the webhook signature. */
  secretKey: string;
};

export const PAYSTACK_API = "https://api.paystack.co";

/**
 * Purchases are on only when PAYSTACK_SECRET_KEY is set. The key's prefix
 * gives the mode. In production (VERCEL_ENV=production) only a live key
 * switches purchases on, so test mode can never take real orders. Returns
 * null when purchases are off.
 */
export function readPaystackConfig(env: Record<string, string | undefined> = process.env): PaystackConfig | null {
  const secretKey = env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey) return null;
  const mode = secretKey.startsWith("sk_live_") ? "live" : secretKey.startsWith("sk_test_") ? "test" : null;
  if (!mode) return null;
  if (env.VERCEL_ENV === "production" && mode !== "live") return null;
  return { mode, secretKey };
}

export type InitializeInput = {
  /** The buyer's email: Paystack needs it and sends its own payment notice. */
  email: string;
  /** One payment attempt's reference (paymentReference). */
  reference: string;
  amountCents: number;
  /** Where Paystack sends the buyer after paying (it adds ?trxref=…&reference=…). */
  callbackUrl: string;
  /** Where Paystack sends the buyer who cancels on its page (metadata.cancel_action). */
  cancelUrl: string;
  orderId: string;
  /** What is bought, shown on the Paystack dashboard. */
  itemName: string;
};

/**
 * The body of POST /transaction/initialize. Amounts are in the currency's
 * subunit (cents for ZAR), as integers. Metadata holds ids and the item
 * name only, never the buyer's name.
 */
export function initializeBody(input: InitializeInput) {
  return {
    email: input.email.trim(),
    amount: input.amountCents,
    currency: "ZAR" as const,
    reference: input.reference,
    callback_url: input.callbackUrl,
    metadata: {
      order_id: input.orderId,
      cancel_action: input.cancelUrl,
      custom_fields: [{ display_name: "Items", variable_name: "items", value: truncate(input.itemName, 200) }],
    },
  };
}

function truncate(s: string, max: number): string {
  const chars = [...s.trim()];
  return chars.length <= max ? chars.join("") : `${chars.slice(0, max - 1).join("")}…`;
}

/**
 * Paystack refuses a reference it has seen before, so every trip to its page
 * gets a fresh one: the order reference plus a random suffix
 * ("GRIT-1001-k3x9q2mf"). Only letters, digits and "-" (Paystack also allows
 * "." and "=").
 */
export function paymentReference(orderReference: string, suffix = randomBytes(5).toString("hex")): string {
  return `${orderReference}-${suffix}`;
}

/** "GRIT-1001-k3x9q2mf" → 1001 for that prefix; null for anything else. */
export function parsePaymentReference(prefix: string, reference: string | undefined | null): number | null {
  const m = reference?.match(/^([A-Z]+)-(\d{1,9})-([a-z0-9]{4,20})$/);
  if (!m || m[1] !== prefix) return null;
  return Number(m[2]);
}

/** x-paystack-signature: HMAC-SHA512 of the raw body, keyed with the secret key, in hex. */
export function webhookSignature(body: string, secretKey: string): string {
  return createHmac("sha512", secretKey).update(body).digest("hex");
}

export function webhookSignatureValid(body: string, header: string | null | undefined, secretKey: string): boolean {
  if (!header || !/^[a-f0-9]{128}$/i.test(header)) return false;
  const want = Buffer.from(webhookSignature(body, secretKey), "hex");
  const got = Buffer.from(header.toLowerCase(), "hex");
  return want.length === got.length && timingSafeEqual(want, got);
}

/** The webhook fields the LMS reads; everything else (the customer, the card) is ignored. */
export type WebhookEvent = { event: string; reference: string | null };

export function parseWebhook(body: string): WebhookEvent | null {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  if (!json || typeof json !== "object") return null;
  const { event, data } = json as { event?: unknown; data?: unknown };
  if (typeof event !== "string") return null;
  const reference = data && typeof data === "object" ? (data as { reference?: unknown }).reference : null;
  return { event, reference: typeof reference === "string" ? reference : null };
}

/** What GET /transaction/verify/:reference says about one payment. */
export type VerifiedPayment = {
  status: string;
  reference: string;
  amountCents: number;
  currency: string;
};

/** The parts of a verify response the LMS checks; null if it isn't one. */
export function parseVerify(json: unknown): VerifiedPayment | null {
  if (!json || typeof json !== "object") return null;
  const { status, data } = json as { status?: unknown; data?: unknown };
  if (status !== true || !data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (typeof d.status !== "string" || typeof d.reference !== "string" || typeof d.currency !== "string") return null;
  if (typeof d.amount !== "number" || !Number.isInteger(d.amount)) return null;
  return { status: d.status, reference: d.reference, amountCents: d.amount, currency: d.currency };
}

/** Paystack's published webhook source addresses (paystack.com/docs/payments/webhooks, "IP whitelisting"). */
export const PAYSTACK_WEBHOOK_IPS = ["52.31.139.75", "52.49.173.169", "52.214.14.220"] as const;

export function webhookSourceAllowed(ip: string | null): boolean {
  if (!ip) return false;
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  return isIP(v4) === 4 && (PAYSTACK_WEBHOOK_IPS as readonly string[]).includes(v4);
}
