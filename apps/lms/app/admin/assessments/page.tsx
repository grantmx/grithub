import Link from "next/link";
import type { Metadata } from "next";
import { createBlueprintAction } from "@/app/admin/assess-actions";
import ui from "@/components/ui.module.css";
import { knowledgeModules, listBlueprints } from "@/lib/server/authoring";
import { requirePage } from "@/lib/server/page";
import { NewAssessmentDialog } from "./NewAssessmentDialog";
import { Alert } from "@/components/Alert";
import { moduleName, moduleHeading } from "@/lib/moduleLabel";

export const metadata: Metadata = { title: "Assessments" };

/** Admin: knowledge assessment blueprints (rules per curriculum component, settings, schedules). */
export default async function AssessmentsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { ctx, actor } = await requirePage("/admin/assessments");
  const { error } = await searchParams;
  const [rows, mods] = await Promise.all([
    listBlueprints(ctx, actor),
    knowledgeModules(ctx, actor),
  ]);
  return (
    <>
      <div className={ui.spread}>
        <h1 className={ui.h1} style={{ margin: 0 }}>
          Assessments
        </h1>
        <div className={ui.row}>
          <Link href="/admin/assessments/coverage" className={ui.secondary}>
            Coverage report
          </Link>
          <NewAssessmentDialog
            modules={mods.map((m) => ({
              id: m.id,
              label: `${moduleHeading(m.code, m.title)} (${m.qualificationTitle})`,
            }))}
            createAction={createBlueprintAction}
          />
        </div>
      </div>
      {error ? (
        <Alert role="alert" tone="error">
          {error}
        </Alert>
      ) : null}
      <div className={ui.tableWrap}>
        <table className={ui.table}>
          <thead>
            <tr>
              <th scope="col">Assessment</th>
              <th scope="col">Module</th>
              <th scope="col">Type</th>
              <th scope="col">Questions</th>
              <th scope="col">Attempts</th>
              <th scope="col">Time</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className={ui.muted}>
                  No assessments yet.
                </td>
              </tr>
            ) : null}
            {rows.map((b) => (
              <tr key={b.id}>
                <td>
                  <Link href={`/admin/assessments/${b.id}`}>{b.title}</Link>
                </td>
                <td>
                  {moduleName(b.moduleCode)}{" "}
                  <span className={ui.hint}>{b.qualificationTitle}</span>
                </td>
                <td>{b.kind}</td>
                <td>{b.questionCount}</td>
                <td>{b.maxAttempts}</td>
                <td>
                  {b.timeLimitMinutes ? `${b.timeLimitMinutes} min` : "–"}
                </td>
                <td
                  className={b.status === "published" ? ui.statusOk : undefined}
                >
                  {b.status === "published" ? "✓ Published" : "Draft"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
