import { eq } from "drizzle-orm";
import { type Database, orders } from "db";
import { type PayfastConfig, signFields } from "@/lib/payfast";
import { type ItnDeps, type ItnResult, handleItn, orderReference } from "@/lib/server/orders";
import type { ReceiptDeps } from "@/lib/server/receipts";
import { makeCtx } from "./helpers";

/**
 * A stand-in for PayFast in tests, for the suites that only need an order
 * paid (the ITN itself is tested in orders.test.ts). The credentials are made
 * up and are not PayFast's; the ITN is built and signed here, and PayFast's
 * validate call and source check are stubbed (no network).
 */
export const CONFIG: PayfastConfig = { mode: "sandbox", merchantId: "10000999", merchantKey: "fakekey123", passphrase: "fake-passphrase" };
export const PAYFAST_IP = "197.97.145.150";

/** The environment that switches purchases on with CONFIG. */
export const ENV = {
  PAYFAST_MERCHANT_ID: CONFIG.merchantId,
  PAYFAST_MERCHANT_KEY: CONFIG.merchantKey,
  PAYFAST_PASSPHRASE: CONFIG.passphrase,
  PAYFAST_MODE: CONFIG.mode,
};

export function fakeDeps(receipts: ReceiptDeps | null = null): ItnDeps {
  return { config: CONFIG, sourceAllowed: async (ip) => ip === PAYFAST_IP, validate: async () => true, receipts };
}

/** Pay an order the way PayFast does: one signed COMPLETE ITN for the order's total. */
export async function payOrder(db: Database, orderId: string, receipts: ReceiptDeps | null = null): Promise<ItnResult> {
  const [o] = await db.select({ number: orders.number, totalCents: orders.totalCents }).from(orders).where(eq(orders.id, orderId));
  const fields: [string, string][] = [
    ["m_payment_id", orderReference(o!.number)],
    ["pf_payment_id", `${Math.floor(Math.random() * 1e9)}`],
    ["payment_status", "COMPLETE"],
    ["item_name", "Fake course"],
    ["amount_gross", `${Math.floor(o!.totalCents / 100)}.${String(o!.totalCents % 100).padStart(2, "0")}`],
    ["email_address", "buyer@example.invalid"],
    ["merchant_id", CONFIG.merchantId],
  ];
  const body = new URLSearchParams([...fields, ["signature", signFields(fields, CONFIG.passphrase)]]).toString();
  return handleItn(makeCtx(db), body, PAYFAST_IP, fakeDeps(receipts));
}
