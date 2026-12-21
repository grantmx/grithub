import { runCron } from "@/lib/server/cron";
import { purgePractice } from "@/lib/server/practiceStore";

// Vercel Cron, daily 04:30 UTC: delete practice items past their 24 hours and
// old practice rate-limit rows (ADR-027). Counts only; no data is returned.
export const dynamic = "force-dynamic";

export function GET(req: Request): Promise<Response> {
  return runCron(req, (ctx) => purgePractice(ctx.db));
}
