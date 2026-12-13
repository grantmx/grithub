import { runCron } from "@/lib/server/cron";
import { runOrderHousekeeping } from "@/lib/server/orders";
import { defaultReceiptDeps } from "@/lib/server/receipts";

// Vercel Cron, daily 02:00 UTC: cancel orders left unpaid for 24 hours, issue
// PIM receipts still missing (including orders paid before phase 4, never
// emailed), and retry order confirmation and claim emails that failed
// (design.md §14, 2026-12-13).
export const dynamic = "force-dynamic";
// Up to 25 receipts a run, each call capped at 10 seconds.
export const maxDuration = 300;

export function GET(req: Request): Promise<Response> {
  return runCron(req, (ctx) => runOrderHousekeeping(ctx, defaultReceiptDeps()));
}
