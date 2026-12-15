import { runCron } from "@/lib/server/cron";
import { runMonthlyGroupsJob } from "@/lib/server/monthlyGroups";

// Vercel Cron, daily 04:00 UTC (06:00 SAST): keep the next monthly groups of
// every paid course ready, with their staff and assessment windows (ADR-025).
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export function GET(req: Request): Promise<Response> {
  return runCron(req, (ctx) => runMonthlyGroupsJob(ctx));
}
