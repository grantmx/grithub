import { cronAuthorized } from "@/lib/server/cron";
import { getPracticeDb, practiceDatabaseConfigured } from "@/lib/server/practiceDb";
import { purgePractice } from "@/lib/server/practiceStore";

// Vercel Cron, daily 04:30 UTC: delete practice items past their 24 hours and
// old practice rate-limit rows, in the separate practice database (ADR-027).
// Counts only; no data is returned. It never touches the LMS database.
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  const noStore = { "Cache-Control": "no-store" };
  if (!cronAuthorized(req)) return new Response("Unauthorized", { status: 401, headers: noStore });
  if (!practiceDatabaseConfigured()) return Response.json({ skipped: "no practice database" }, { headers: noStore });
  try {
    return Response.json(await purgePractice(getPracticeDb()), { headers: noStore });
  } catch (e) {
    console.error(`[cron] practice purge failed: ${e instanceof Error ? e.name : "error"}`);
    return new Response("Job failed", { status: 500, headers: noStore });
  }
}
