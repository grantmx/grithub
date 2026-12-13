import { runCron } from "@/lib/server/cron";
import { runOrderHousekeeping } from "@/lib/server/orders";

// Vercel Cron, daily 02:00 UTC: cancel orders left unpaid for 24 hours and
// retry order confirmation emails that failed (design.md §14, 2026-12-13).
export const dynamic = "force-dynamic";

export function GET(req: Request): Promise<Response> {
  return runCron(req, (ctx) => runOrderHousekeeping(ctx));
}
