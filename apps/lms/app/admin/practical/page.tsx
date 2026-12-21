import type { Metadata } from "next";
import {
  createBriefAction,
  publishBriefsAction,
} from "@/app/admin/assess-actions";
import { listBriefs, practicalModules } from "@/lib/server/briefAuthoring";
import { requirePage } from "@/lib/server/page";
import { Alert } from "@/components/Alert";
import { BriefTable } from "./BriefTable";
import { moduleName, moduleHeading } from "@/lib/moduleLabel";

export const metadata: Metadata = { title: "Practical tasks" };

/** Admin: practical briefs (criteria, variants, schedules). No workplace module, logbook or mentor. */
export default async function PracticalAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; published?: string }>;
}) {
  const { ctx, actor } = await requirePage("/admin/practical");
  const { error, published } = await searchParams;
  const done = (published && /^\d{1,3}$/.test(published) && published !== "0") ? published : null;
  const [rows, mods] = await Promise.all([
    listBriefs(ctx, actor),
    practicalModules(ctx, actor),
  ]);
  return (
    <>
      {done ? (
        <Alert role="status" tone="success">
          Published {done} {done === "1" ? "task" : "tasks"}.
        </Alert>
      ) : null}
      {error ? (
        <Alert role="alert" tone="error">
          {error}
        </Alert>
      ) : null}
      <BriefTable
        publishAction={publishBriefsAction}
        createAction={createBriefAction}
        modules={mods.map((m) => ({
          id: m.id,
          label: `${moduleHeading(m.code, m.title)} (${m.qualificationTitle})`,
        }))}
        rows={rows.map((b) => ({
          id: b.id,
          title: b.title,
          course: b.qualificationTitle,
          module: `${moduleName(b.moduleCode)} · ${b.component}`,
          mode: b.mode,
          criteria: b.criteria,
          variants: b.variants,
          maxAttempts: b.maxAttempts,
          published: b.status === "published",
          blocker: b.blocker,
        }))}
      />
    </>
  );
}
