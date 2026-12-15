import type { Metadata } from "next";
import ui from "@/components/ui.module.css";
import { formatGroupDate } from "@/lib/intake";
import { intakeReport } from "@/lib/server/intakeReport";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Intakes" };

const STATUS = { upcoming: "Upcoming", running: "Running", closed: "Closed" } as const;

/**
 * Admin → Intakes (ADR-025, design.md §14 2026-12-15): how each monthly group
 * of each paid course went. Counts only.
 */
export default async function IntakesPage() {
  const { ctx, actor } = await requirePage("/admin/intakes");
  const rows = await intakeReport(ctx, actor);
  return (
    <>
      <div className={ui.spread}>
        <h1 className={ui.h1} style={{ margin: 0 }}>
          Intakes
        </h1>
        {rows.length > 0 ? (
          <a className={ui.secondary} href="/admin/intakes/csv">
            Download CSV
          </a>
        ) : null}
      </div>
      <p className={ui.hint}>
        Monthly groups of paid courses. Pass rate counts learners whose group has closed: completed out of completed plus
        unfinished. Deferred and moved learners are counted in the group they left.
      </p>
      {rows.length === 0 ? (
        <p className={ui.muted}>No monthly groups yet. Turn them on in a paid course&apos;s edit page.</p>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Course</th>
                <th scope="col">Group</th>
                <th scope="col">Dates</th>
                <th scope="col">Status</th>
                <th scope="col">Learners</th>
                <th scope="col">Completed</th>
                <th scope="col">Closed unfinished</th>
                <th scope="col">Deferred</th>
                <th scope="col">Moved</th>
                <th scope="col">Pass rate</th>
                <th scope="col">Avg. days to finish</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.cohortId}>
                  <td>{r.course}</td>
                  <td>{r.group}</td>
                  <td>
                    {formatGroupDate(r.startsOn)} → {formatGroupDate(r.endsOn)}
                  </td>
                  <td>{STATUS[r.status]}</td>
                  <td>{r.learners}</td>
                  <td>{r.completed}</td>
                  <td>{r.closedUnfinished}</td>
                  <td>{r.deferred}</td>
                  <td>{r.moved}</td>
                  <td>{r.passRatePercent === null ? "—" : `${r.passRatePercent}%`}</td>
                  <td>{r.averageDaysToFinish ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
