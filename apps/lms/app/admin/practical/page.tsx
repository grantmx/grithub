import type { Metadata } from "next";
import {
  createBriefAction,
  publishBriefsAction,
} from "@/app/admin/assess-actions";
import ui from "@/components/ui.module.css";
import { listBriefs, practicalModules } from "@/lib/server/briefAuthoring";
import { requirePage } from "@/lib/server/page";
import { SubmitButton } from "@/components/SubmitButton";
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
  const done =
    published && /^\d{1,3}$/.test(published) && published !== "0"
      ? published
      : null;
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

      <h2 className={ui.h2}>New practical task</h2>
      <form
        action={createBriefAction}
        className={ui.stack}
        style={{ maxWidth: "57.6rem" }}
      >
        <div className={ui.field}>
          <label htmlFor="moduleId" className={ui.label}>
            Practical module
          </label>
          <select id="moduleId" name="moduleId" className={ui.select} required>
            {mods.map((m) => (
              <option key={m.id} value={m.id}>
                {moduleHeading(m.code, m.title)} ({m.qualificationTitle})
              </option>
            ))}
          </select>
        </div>
        <div className={ui.field}>
          <label htmlFor="title" className={ui.label}>
            Title
          </label>
          <input
            placeholder=" "
            id="title"
            name="title"
            className={ui.input}
            required
            maxLength={200}
          />
        </div>
        <div className={ui.field}>
          <label htmlFor="component" className={ui.label}>
            Curriculum component
          </label>
          <input
            id="component"
            name="component"
            className={ui.input}
            required
            maxLength={100}
            placeholder="e.g. PM-01-PS01"
          />
          <p className={ui.hint}>
            Every variant of this task is tagged to this component and shares
            the same criteria.
          </p>
        </div>
        <div className={ui.field}>
          <label htmlFor="instructions" className={ui.label}>
            Instructions
          </label>
          <textarea
            placeholder=" "
            id="instructions"
            name="instructions"
            className={ui.input}
            rows={4}
            required
            aria-describedby="instructions-hint"
          />
          <p id="instructions-hint" className={ui.hint}>
            Every variant uses these instructions.
          </p>
        </div>
        <fieldset
          className={ui.field}
          style={{ border: 0, padding: 0, margin: 0 }}
        >
          <legend className={ui.label}>How it is assessed</legend>
          <label className={ui.checkbox}>
            <input type="radio" name="mode" value="submission" defaultChecked />{" "}
            Learner submits evidence (files and links)
          </label>
          <label className={ui.checkbox}>
            <input type="radio" name="mode" value="observed" /> Assessor
            observes on an assessment day
          </label>
        </fieldset>
        <div className={ui.field}>
          <label htmlFor="maxAttempts" className={ui.label}>
            Attempts
          </label>
          <input
            id="maxAttempts"
            name="maxAttempts"
            type="number"
            min={1}
            max={10}
            className={ui.input}
            placeholder="2 (1 + 1 reassessment)"
          />
        </div>
        <SubmitButton type="submit" className={ui.button}>
          Create draft
        </SubmitButton>
      </form>
    </>
  );
}
