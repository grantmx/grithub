import { createHash } from "node:crypto";
import { isIP } from "node:net";

/**
 * PayFast hosted checkout and ITN checks (docs/lms/bundles-and-payments.md,
 * ADR-024). Pure: no network, no database. The ITN handler in
 * lib/server/orders.ts adds the source-address lookup and PayFast's validate
 * call. No card data ever reaches the LMS.
 */

export type PayfastMode = "sandbox" | "live";

export type PayfastConfig = {
  mode: PayfastMode;
  merchantId: string;
  merchantKey: string;
  /** Required: without it anyone could forge a signature from public data. */
  passphrase: string;
};

export const payfastHost = (mode: PayfastMode) =>
  mode === "live" ? "www.payfast.co.za" : "sandbox.payfast.co.za";

/** Where the browser posts the checkout form. */
export const processUrl = (mode: PayfastMode) => `https://${payfastHost(mode)}/eng/process`;

/** Server-to-server confirmation of an ITN ("VALID" / "INVALID"). */
export const validateUrl = (mode: PayfastMode) => `https://${payfastHost(mode)}/eng/query/validate`;

/**
 * Purchases are on only when every credential is set. In production
 * (VERCEL_ENV=production) they also need PAYFAST_MODE=live, so the sandbox
 * can never take real orders. Returns null when purchases are off.
 */
export function readPayfastConfig(env: Record<string, string | undefined> = process.env): PayfastConfig | null {
  const merchantId = env.PAYFAST_MERCHANT_ID?.trim();
  const merchantKey = env.PAYFAST_MERCHANT_KEY?.trim();
  const passphrase = env.PAYFAST_PASSPHRASE?.trim();
  const mode = env.PAYFAST_MODE?.trim();
  if (!merchantId || !merchantKey || !passphrase) return null;
  if (mode !== "sandbox" && mode !== "live") return null;
  if (env.VERCEL_ENV === "production" && mode !== "live") return null;
  return { mode, merchantId, merchantKey, passphrase };
}

/**
 * PHP's urlencode(), which PayFast's signature uses: everything except
 * letters, digits and -_. is percent-encoded (upper-case hex), and spaces
 * become "+".
 */
export function phpUrlencode(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, "+");
}

/** MD5 signature over "key=value&…" (in the given order) plus the passphrase. */
export function signFields(fields: ReadonlyArray<readonly [string, string]>, passphrase: string): string {
  const base = fields.map(([k, v]) => `${k}=${phpUrlencode(v)}`).join("&");
  return createHash("md5").update(`${base}&passphrase=${phpUrlencode(passphrase)}`).digest("hex");
}

/** "450.00": PayFast amounts are rand with two decimals. */
export function centsToAmount(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

/** "450.00" or "450" → 45000; null for anything else. */
export function amountToCents(raw: string | undefined): number | null {
  if (!raw || !/^\d{1,9}(\.\d{1,2})?$/.test(raw.trim())) return null;
  const [whole, frac = ""] = raw.trim().split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export type CheckoutInput = {
  returnUrl: string;
  cancelUrl: string;
  notifyUrl: string;
  /** The buyer's email: PayFast prefills it and sends its own payment notice. */
  email: string;
  /** "GRIT-1001": the payment reference in PayFast (m_payment_id). */
  reference: string;
  amountCents: number;
  /** What is bought (PayFast allows 100 characters). */
  itemName: string;
};

/**
 * The hidden fields of the checkout form, in PayFast's documented order,
 * with the signature last. Empty values are left out (they aren't signed).
 */
export function checkoutFields(config: PayfastConfig, input: CheckoutInput): [string, string][] {
  const fields: [string, string][] = (
    [
      ["merchant_id", config.merchantId],
      ["merchant_key", config.merchantKey],
      ["return_url", input.returnUrl],
      ["cancel_url", input.cancelUrl],
      ["notify_url", input.notifyUrl],
      ["email_address", input.email],
      ["m_payment_id", input.reference],
      ["amount", centsToAmount(input.amountCents)],
      ["item_name", truncate(input.itemName, 100)],
    ] as [string, string][]
  )
    .map(([k, v]) => [k, v.trim()] as [string, string])
    .filter(([, v]) => v !== "");
  return [...fields, ["signature", signFields(fields, config.passphrase)]];
}

function truncate(s: string, max: number): string {
  const chars = [...s.trim()];
  return chars.length <= max ? chars.join("") : `${chars.slice(0, max - 1).join("")}…`;
}

/**
 * An ITN body ("a=1&b=2&signature=…") as ordered pairs. The signature covers
 * every field except "signature", in the order PayFast sent them.
 */
export function parseItn(body: string): [string, string][] {
  return [...new URLSearchParams(body).entries()];
}

/** The body sent back to PayFast's validate endpoint: every field but the signature. */
export function itnParamString(pairs: ReadonlyArray<readonly [string, string]>): string {
  return pairs
    .filter(([k]) => k !== "signature")
    .map(([k, v]) => `${k}=${phpUrlencode(v)}`)
    .join("&");
}

export function itnSignatureValid(pairs: ReadonlyArray<readonly [string, string]>, passphrase: string): boolean {
  const given = pairs.find(([k]) => k === "signature")?.[1];
  if (!given || !/^[a-f0-9]{32}$/i.test(given)) return false;
  const fields = pairs.filter(([k]) => k !== "signature");
  const got = given.toLowerCase();
  if (signFields(fields, passphrase) === got) return true;
  // PayFast's own Node sample encodes with encodeURIComponent (leaves !'()*~
  // alone). Both forms need the secret passphrase, so accepting either is safe.
  const js = (v: string) => encodeURIComponent(v).replace(/%20/g, "+");
  const base = fields.map(([k, v]) => `${k}=${js(v)}`).join("&");
  return createHash("md5").update(`${base}&passphrase=${js(passphrase)}`).digest("hex") === got;
}

/** PayFast's published ITN source ranges (developers.payfast.co.za, "Valid IP ranges"). */
export const PAYFAST_ITN_RANGES = [
  "197.97.145.144/28",
  "41.74.179.192/27",
  "102.216.36.0/28",
  "102.216.36.128/28",
  "144.126.193.139/32",
] as const;

/** Hosts whose addresses may also send ITNs (resolved at request time). */
export const PAYFAST_ITN_HOSTS = [
  "www.payfast.co.za",
  "sandbox.payfast.co.za",
  "w1w.payfast.co.za",
  "w2w.payfast.co.za",
] as const;

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;
}

/** True when an IPv4 address falls in one of the CIDR ranges. */
export function ipInRanges(ip: string, ranges: readonly string[]): boolean {
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (isIP(v4) !== 4) return false;
  const addr = ipv4ToInt(v4);
  return ranges.some((r) => {
    const [base, bits = "32"] = r.split("/");
    const n = Number(bits);
    const mask = n === 0 ? 0 : (~0 << (32 - n)) >>> 0;
    return (addr & mask) === (ipv4ToInt(base!) & mask);
  });
}

/** "GRIT-1001" → 1001 for that prefix; null for anything else. */
export function parseOrderReference(prefix: string, reference: string | undefined): number | null {
  const m = reference?.match(/^([A-Z]+)-(\d{1,9})$/);
  if (!m || m[1] !== prefix) return null;
  return Number(m[2]);
}
