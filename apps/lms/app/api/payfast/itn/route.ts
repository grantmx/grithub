import { clientIp, getDb } from "@/lib/server/request";
import { readAuthConfig } from "@/lib/server/env";
import { defaultItnDeps, handleItn } from "@/lib/server/orders";

/**
 * PayFast ITN (Instant Transaction Notification), server to server
 * (docs/lms/bundles-and-payments.md). Public route: every request is checked
 * by signature, source address, merchant, amount and PayFast's validate call
 * in lib/server/orders.ts. The body carries the buyer's name and email, so it
 * is never logged. 200 = handled; 400 = rejected; 500 = try again later.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const ctx = { db: getDb(), config: readAuthConfig(), ipHash: null, now: () => new Date() };
  let result;
  try {
    result = await handleItn(ctx, await req.text(), clientIp(req.headers), defaultItnDeps());
  } catch (e) {
    console.error(`[payfast] ITN failed: ${(e as Error).message}`);
    result = { http: 500 as const };
  }
  return new Response(result.http === 200 ? "OK" : "", { status: result.http, headers: { "Cache-Control": "no-store" } });
}
