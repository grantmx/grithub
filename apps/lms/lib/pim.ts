/**
 * Receipts from Please Invoice Me (PIM), phase 4 of
 * docs/lms/bundles-and-payments.md (ADR-024; design.md §14, 2026-12-13).
 * Pure: config, the request body and reading PIM's answer. The calls are in
 * lib/server/receipts.ts. PIM's contract is its docs/INTEGRATION_API.md,
 * section 5 "Receipts for one-off payers".
 *
 * - One receipt per paid order, to the buyer as a one-off payer (buyers are
 *   never PIM customers), already paid, with the PayFast payment id.
 * - send: false. PIM doesn't email it; the LMS's own order confirmation
 *   links to it (design.md §14: one email).
 * - The idempotency key is the order id, so retrying can never make two.
 */

export type PimConfig = { url: string; apiKey: string };

/** Null unless both are set; the URL must be https (http only for localhost outside production). */
export function readPimConfig(env: Record<string, string | undefined> = process.env): PimConfig | null {
  const url = env.PIM_URL?.trim().replace(/\/+$/, "");
  const apiKey = env.PIM_API_KEY?.trim();
  if (!url || !apiKey) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const local = parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname) && env.VERCEL_ENV !== "production";
  if (parsed.protocol !== "https:" && !local) return null;
  return { url: parsed.origin, apiKey };
}

export const receiptsUrl = (c: PimConfig) => `${c.url}/api/integrations/v1/invoices`;
export const receiptIdempotencyKey = (orderId: string) => `lms-order-${orderId}`;

export type ReceiptLineInput = {
  title: string;
  kind: "accredited" | "short_course";
  bundleTitle: string | null;
  quantity: number;
  unitCents: number;
};

/** "Customer Service Basics (short course, Front Desk bundle)". People's names never appear. */
export function receiptLineDescription(l: Pick<ReceiptLineInput, "title" | "kind" | "bundleTitle">): string {
  const kind = l.kind === "short_course" ? "short course" : "accredited programme, paid seat";
  const text = `${l.title} (${kind}${l.bundleTitle ? `, ${l.bundleTitle} bundle` : ""})`;
  return text.length > 500 ? `${text.slice(0, 497)}...` : text;
}

/** "2026-12" for a time, in South African time. */
export function sastMonth(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}`;
}

export type ReceiptOrder = {
  orderId: string;
  /** "GRIT-1042": kept with each line for GRIT Hub's own lookups (never printed). */
  reference: string;
  paidAt: Date;
  /** PayFast's payment id (orders paid with Paystack before 2026-12-24: its reference). */
  paymentReference: string;
  payer: { name: string; email: string; companyName: string | null };
  lines: ReceiptLineInput[];
};

export function buildReceiptPayload(o: ReceiptOrder) {
  return {
    idempotencyKey: receiptIdempotencyKey(o.orderId),
    type: "receipt" as const,
    send: false,
    period: { month: sastMonth(o.paidAt), timezone: "Africa/Johannesburg" },
    currency: "ZAR" as const,
    payer: {
      name: o.payer.name.trim().slice(0, 200),
      email: o.payer.email,
      ...(o.payer.companyName ? { companyName: o.payer.companyName.slice(0, 200) } : {}),
    },
    payment: { method: "online" as const, reference: o.paymentReference.slice(0, 100), paidAt: o.paidAt.toISOString() },
    lines: o.lines.map((l) => ({
      description: receiptLineDescription(l),
      quantity: l.quantity,
      unitNet: l.unitCents / 100,
      meta: { order: o.reference },
    })),
  };
}

export type IssuedReceipt = { id: string; number: string; url: string };

/** The receipt in a 200/201 answer (or a replay), or null if it isn't one. */
export function readReceiptResponse(body: unknown): IssuedReceipt | null {
  if (!body || typeof body !== "object") return null;
  const inv = (body as { invoice?: unknown }).invoice;
  if (!inv || typeof inv !== "object") return null;
  const { id, number, url, type } = inv as Record<string, unknown>;
  if (type !== "receipt" || typeof id !== "string" || typeof number !== "string" || typeof url !== "string") return null;
  if (!id || !number || number.length > 60 || !url.startsWith("https://") || url.length > 2000) return null;
  return { id, number, url };
}

/** PIM's error code ("unauthorized", "validation_failed", …) or "http_<status>": short, never the body. */
export function receiptErrorCode(status: number, body: unknown): string {
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  if (typeof code === "string" && /^[a-z_]{1,40}$/.test(code)) return code;
  return `http_${status}`;
}

/** What staff see for an error code on Admin → Orders. */
export function receiptErrorLabel(code: string | null): string {
  switch (code) {
    case null:
      return "Not tried yet";
    case "not_configured":
      return "PIM isn't set up (PIM_URL and PIM_API_KEY)";
    case "unauthorized":
      return "PIM didn't accept the API key";
    case "plan_required":
      return "PIM's plan doesn't allow API keys";
    case "validation_failed":
      return "PIM rejected the receipt details";
    case "rate_limited":
      return "PIM is busy (too many requests)";
    case "request_in_progress":
      return "PIM is still working on it";
    case "unreachable":
      return "PIM couldn't be reached";
    case "bad_response":
      return "PIM's answer wasn't a receipt";
    default:
      return `PIM error (${code})`;
  }
}
