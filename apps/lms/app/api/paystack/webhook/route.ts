import { clientIp, getDb } from "@/lib/server/request";
import { readAuthConfig } from "@/lib/server/env";
import { defaultWebhookDeps, handlePaystackWebhook } from "@/lib/server/orders";

/**
 * Paystack webhook, server to server (docs/lms/bundles-and-payments.md;
 * ADR-024). Public route: every request is checked by signature
 * (x-paystack-signature), source address and order, then confirmed with
 * Paystack's verify call in lib/server/orders.ts. The body carries the
 * buyer's details, so it is never logged. 200 = handled; 400 = rejected;
 * 500 = try again later (Paystack retries).
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const ctx = { db: getDb(), config: readAuthConfig(), ipHash: null, now: () => new Date() };
  let result;
  try {
    result = await handlePaystackWebhook(
      ctx,
      await req.text(),
      req.headers.get("x-paystack-signature"),
      clientIp(req.headers),
      defaultWebhookDeps(),
    );
  } catch (e) {
    console.error(`[paystack] webhook failed: ${(e as Error).message}`);
    result = { http: 500 as const };
  }
  return new Response(result.http === 200 ? "OK" : "", { status: result.http, headers: { "Cache-Control": "no-store" } });
}
