import { and, asc, eq, sql } from "drizzle-orm";
import { cohorts, enrolments, qualifications } from "db";
import type { AccessContext } from "@/lib/access";
import { sastToday } from "@/lib/intake";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { ADMIN } from "./onboarding";

/**
 * Intakes report (ADR-025, design.md §14 2026-12-15): per course and monthly
 * group, how learners got on. Counts only, no names. SDP admins.
 */
export type IntakeRow = {
  cohortId: string;
  course: string;
  group: string;
  startsOn: string;
  endsOn: string;
  status: "upcoming" | "running" | "closed";
  learners: number;
  completed: number;
  closedUnfinished: number;
  deferred: number;
  moved: number;
  /** Completed out of those whose group has closed (or who completed); null before anyone could finish. */
  passRatePercent: number | null;
  averageDaysToFinish: number | null;
};

export async function intakeReport(ctx: ServerCtx, actor: AccessContext | null, purpose: "viewed" | "exported" = "viewed"): Promise<IntakeRow[]> {
  const a = await authorize(ctx, actor, ADMIN, "admin.intakeReport");
  const today = sastToday(ctx.now());
  const rows = await ctx.db
    .select({
      cohortId: cohorts.id,
      course: qualifications.title,
      group: cohorts.name,
      startsOn: cohorts.startsOn,
      endsOn: cohorts.endsOn,
      learners: sql<number>`count(${enrolments.id}) filter (where ${enrolments.status} <> 'withdrawn' or ${enrolments.endedReason} = 'closed')::int`,
      completed: sql<number>`count(${enrolments.id}) filter (where ${enrolments.status} = 'completed')::int`,
      active: sql<number>`count(${enrolments.id}) filter (where ${enrolments.status} = 'active')::int`,
      deferred: sql<number>`count(${enrolments.id}) filter (where ${enrolments.endedReason} = 'deferred')::int`,
      moved: sql<number>`count(${enrolments.id}) filter (where ${enrolments.endedReason} = 'moved')::int`,
      averageDays: sql<number | null>`avg(((${enrolments.completedAt} at time zone 'Africa/Johannesburg')::date - ${cohorts.startsOn}) + 1) filter (where ${enrolments.status} = 'completed')`,
    })
    .from(cohorts)
    .innerJoin(qualifications, eq(qualifications.id, cohorts.qualificationId))
    .leftJoin(enrolments, eq(enrolments.cohortId, cohorts.id))
    .where(and(eq(cohorts.rolling, true)))
    .groupBy(cohorts.id, qualifications.title)
    .orderBy(asc(qualifications.title), asc(cohorts.startsOn));
  if (purpose === "exported") {
    await writeAudit(ctx, { action: "admin.intake_report.exported", actorId: a.userId, entityType: "report", entityId: null, after: { groups: rows.length } });
  }
  return rows.map((r) => {
    const endsOn = r.endsOn!;
    const status = today < r.startsOn ? "upcoming" : today > endsOn ? "closed" : "running";
    const closedUnfinished = status === "closed" ? r.active : 0;
    const finishedOrClosed = r.completed + closedUnfinished;
    return {
      cohortId: r.cohortId,
      course: r.course,
      group: r.group,
      startsOn: r.startsOn,
      endsOn,
      status,
      learners: r.learners,
      completed: r.completed,
      closedUnfinished,
      deferred: r.deferred,
      moved: r.moved,
      passRatePercent: status === "closed" && finishedOrClosed > 0 ? Math.round((r.completed / finishedOrClosed) * 100) : null,
      averageDaysToFinish: r.averageDays === null ? null : Math.round(Number(r.averageDays)),
    };
  });
}

const cell = (v: string | number | null) => {
  const s = v === null ? "" : String(v);
  return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"` : s;
};

export function intakeReportCsv(rows: IntakeRow[]): string {
  const head = ["Course", "Group", "Starts", "Ends", "Status", "Learners", "Completed", "Closed unfinished", "Deferred", "Moved", "Pass rate %", "Average days to finish"];
  const body = rows.map((r) =>
    [r.course, r.group, r.startsOn, r.endsOn, r.status, r.learners, r.completed, r.closedUnfinished, r.deferred, r.moved, r.passRatePercent, r.averageDaysToFinish]
      .map(cell)
      .join(","),
  );
  return [head.join(","), ...body].join("\n") + "\n";
}
