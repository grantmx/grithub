import { AccessDeniedError } from "@/lib/server/auth";
import { intakeReport, intakeReportCsv } from "@/lib/server/intakeReport";
import { getActor, getServerCtx } from "@/lib/server/request";

/** GET /admin/intakes/csv: the intakes report (counts only, no names). */
export async function GET(): Promise<Response> {
  const ctx = await getServerCtx();
  try {
    const rows = await intakeReport(ctx, await getActor(ctx), "exported");
    return new Response(intakeReportCsv(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="intakes.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    if (e instanceof AccessDeniedError) return new Response("Forbidden", { status: 403 });
    throw e;
  }
}
