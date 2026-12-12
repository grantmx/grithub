"use client";

import Link from "next/link";
import { type ChangeEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { zipSync } from "fflate";
import { PublishCourseForm } from "@/app/admin/courses/CourseForms";
import ui from "@/components/ui.module.css";
import styles from "./import.module.css";
import { PackageHelp } from "./PackageHelp";
import {
  type ImportProgress,
  type ImportStep,
  stepsFor,
} from "@/lib/contentImport/steps";
import type { Finding } from "@/lib/contentImport/text";
import type { EntityCount } from "@/lib/server/contentImport";
import type { ImportState } from "@/lib/server/contentImportRun";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";
import clsx from "clsx";

type Mode = "check" | "import";
type StepState = Partial<Record<ImportStep, ImportProgress>>;

/**
 * Live step list while a check or import runs (design.md §14, 2026-12-05):
 * a tick for finished steps, a running count for the current one.
 */
function Progress({
  mode,
  title,
  steps,
}: {
  mode: Mode;
  title: string;
  steps: StepState;
}) {
  return (
    <div className={ui.stack} role="status" aria-live="polite">
      <p>
        <strong>
          {mode === "check" ? "Checking" : "Saving"} {title}…
        </strong>
      </p>
      <ol className={styles.steps}>
        {stepsFor(steps.read?.kind).map((s) => {
          const p = steps[s.id];
          const state = p?.status === "done" ? "done" : p ? "running" : "waiting";
          return (
            <li key={s.id} className={styles.step} data-state={state}>
              <span className={styles.stepMark} aria-hidden="true">
                {state === "done" ? "✓" : ""}
              </span>
              <span>
                {s.label}
                {p?.total !== undefined && p.total > 0
                  ? state === "done"
                    ? ` (${p.total})`
                    : ` ${p.done ?? 0} of ${p.total}`
                  : ""}
                <span className={ui.srOnly}>
                  {state === "done" ? ", done" : state === "running" ? ", in progress" : ", waiting"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

type Picked = { name: string; files: number; zip: Blob };
type StreamLine =
  | ({ type: "progress" } & ImportProgress)
  | { type: "result"; state: ImportState }
  | { type: "redirect"; to: string };

/** Zip a folder chosen in the browser; hidden files (.DS_Store, .git) are left out. */
async function zipFolder(list: FileList): Promise<Picked | null> {
  const entries: Record<string, Uint8Array> = {};
  let top = "";
  for (const f of Array.from(list)) {
    const rel = f.webkitRelativePath || f.name;
    if (rel.split("/").some((p) => p.startsWith("."))) continue;
    top ||= rel.split("/")[0] ?? "";
    entries[rel] = new Uint8Array(await f.arrayBuffer());
  }
  const count = Object.keys(entries).length;
  if (count === 0) return null;
  return {
    name: top || "Folder",
    files: count,
    zip: new Blob([zipSync(entries, { level: 6 })], {
      type: "application/zip",
    }),
  };
}

function CountsTable({
  counts,
  shortCourse,
}: {
  counts: NonNullable<Extract<ImportState, { stage: "checked" }>["counts"]>;
  shortCourse: boolean;
}) {
  const rows: [string, EntityCount][] = shortCourse
    ? [
        ["Course details", counts.qualification],
        ["Modules", counts.modules],
        ["Lessons", counts.sections],
        ["Lesson texts", counts.sectionTexts],
        ["Audio and video scripts", counts.mediaScripts],
        ["Glossary terms", counts.glossaryTerms],
        ["Question banks", counts.questionBanks],
        ["Questions", counts.questions],
        ["Final exam", counts.finalExam],
        ["Open enrolment", counts.openCohort],
      ]
    : [
        ["Course details", counts.qualification],
        ["Modules", counts.modules],
        ["Curriculum components", counts.components],
        ["Sections", counts.sections],
        ["Lesson texts", counts.sectionTexts],
        ["Audio and video scripts", counts.mediaScripts],
        ["Glossary terms", counts.glossaryTerms],
        ["Question banks", counts.questionBanks],
        ["Questions", counts.questions],
        ["Practical briefs", counts.briefs],
      ];
  return (
    <div className={ui.tableWrap}>
      <table className={ui.table}>
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col">New</th>
            <th scope="col">Changed</th>
            <th scope="col">Unchanged</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, c]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{c.created}</td>
              <td>{c.updated}</td>
              <td>{c.unchanged}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FindingList({ items }: { items: Finding[] }) {
  return (
    <ul>
      {items.map((f, i) => (
        <li key={`${f.code}-${f.where}-${i}`}>
          <strong>{f.where}</strong>: {f.message}
        </li>
      ))}
    </ul>
  );
}

function Findings({ findings }: { findings: Finding[] }) {
  const errors = findings.filter((f) => f.level === "error");
  const warnings = findings.filter((f) => f.level === "warning");
  const notes = findings.filter(
    (f) => f.level === "info" && f.code !== "skipped_file",
  );
  return (
    <>
      {errors.length > 0 ? (
        <div className={ui.bannerError} role="alert">
          <p>
            <strong>
              {errors.length} {errors.length === 1 ? "error" : "errors"} to fix
              before importing
            </strong>
          </p>
          <FindingList items={errors} />
        </div>
      ) : null}
      {warnings.length + notes.length > 0 ? (
        <details>
          <summary>
            {warnings.length} {warnings.length === 1 ? "warning" : "warnings"}{" "}
            and {notes.length} {notes.length === 1 ? "note" : "notes"}
          </summary>
          {warnings.length > 0 ? (
            <>
              <h3 className={ui.h2}>Warnings</h3>
              <FindingList items={warnings} />
            </>
          ) : null}
          {notes.length > 0 ? (
            <>
              <h3 className={ui.h2}>Notes</h3>
              <FindingList items={notes} />
            </>
          ) : null}
        </details>
      ) : null}
    </>
  );
}

const statusLabel = (e: { status: string; archived: boolean }) =>
  e.archived || e.status === "archived"
    ? "Archived"
    : e.status === "active"
      ? "Listed on Learn"
      : "Draft, not listed";

/**
 * Staff → Import a course (design.md §14, 2026-12-03): choose a folder or a
 * .zip → check report (nothing saved) → Import → SDP admins publish.
 */
export function ImportCourse({
  canPublish,
  topics,
}: {
  canPublish: boolean;
  topics: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [state, setState] = useState<ImportState>({ stage: "upload" });
  const [running, setRunning] = useState<Mode | null>(null);
  const [steps, setSteps] = useState<StepState>({});
  const pending = running !== null;
  const folderRef = useRef<HTMLInputElement>(null);
  const zipRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setPicked(null);
    setState({ stage: "upload" });
    if (folderRef.current) folderRef.current.value = "";
    if (zipRef.current) zipRef.current.value = "";
  };

  const onFolder = async (e: ChangeEvent<HTMLInputElement>) => {
    const list = e.currentTarget.files;
    if (!list?.length) return;
    const p = await zipFolder(list);
    setState(
      p
        ? { stage: "upload" }
        : { stage: "upload", error: "That folder has no package files." },
    );
    setPicked(p);
  };

  const onZip = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.currentTarget.files?.[0];
    if (!f) return;
    setState({ stage: "upload" });
    setPicked({ name: f.name, files: 0, zip: f });
  };

  /** POST to /api/content-import and follow its step-by-step stream. */
  const send = async (mode: Mode) => {
    if (!picked || running) return;
    const form = new FormData();
    form.set("package", picked.zip, "package.zip");
    form.set("mode", mode);
    setSteps({});
    setRunning(mode);
    try {
      const res = await fetch("/api/content-import", { method: "POST", body: form });
      if (!res.body || (!res.ok && res.status !== 400)) {
        setState({ stage: "upload", error: res.status === 401 ? "Sign in again." : "Something went wrong. Nothing was saved. Please try again." });
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (value) buffer += value;
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (line) handle(JSON.parse(line) as StreamLine);
        }
        if (done) break;
      }
      if (buffer.trim()) handle(JSON.parse(buffer) as StreamLine);
    } catch {
      setState({ stage: "upload", error: "The connection was lost. Check whether the import finished before trying again." });
    } finally {
      setRunning(null);
    }
  };

  const handle = (line: StreamLine) => {
    if (line.type === "progress") {
      const p: ImportProgress = { step: line.step, status: line.status, done: line.done, total: line.total, kind: line.kind };
      setSteps((prev) => {
        const next = { ...prev, [p.step]: p };
        // Every step before the current one is finished.
        for (const s of stepsFor(next.read?.kind)) {
          if (s.id === p.step) break;
          const before = next[s.id];
          if (!before || before.status !== "done") next[s.id] = { ...(before ?? { step: s.id }), status: "done" };
        }
        return next;
      });
    } else if (line.type === "redirect") {
      router.push(line.to);
    } else setState(line.state);
  };

  if (running) {
    const title =
      state.stage !== "upload" && state.summary ? state.summary.title : (picked?.name ?? "the package");
    return <Progress mode={running} title={title} steps={steps} />;
  }

  if (state.stage === "done") {
    const { summary, existing, counts } = state;
    const listed = existing?.status === "active" && !existing.archived;
    return (
      <div className={ui.stack}>
        <Alert tone="success" stay role="status">
          Saved {summary.title}
          {existing ? " (update)" : ""} as a draft. Everything new or changed
          stays a draft until{" "}
          {summary.kind === "short_course"
            ? "an SDP admin approves the course."
            : "an assessor and a moderator approve it."}
          {counts.keptLmsEdits > 0
            ? ` ${counts.keptLmsEdits} item(s) edited in the LMS were kept.`
            : ""}
        </Alert>
        <p>
          <Link href="/staff/content-review">Open Content review</Link>
        </p>
        <h2 className={ui.h2}>Publish</h2>
        {listed ? (
          <p>Already listed on Learn.</p>
        ) : canPublish ? (
          <>
            <p className={ui.hint}>
              Publishing lists the course on Learn. Each lesson opens to
              learners only once it&apos;s approved.
            </p>
            <PublishCourseForm
              course={{
                id: state.qualificationId,
                title: summary.title,
                topicIds: [],
                summary: null,
              }}
              topics={topics}
            />
          </>
        ) : (
          <p>Waiting for an admin to publish it on Learn.</p>
        )}
        <button type="button" className={ui.secondary} onClick={reset}>
          Import another course
        </button>
      </div>
    );
  }

  if (state.stage === "checked") {
    const { summary, existing, counts, findings } = state;
    const blocked =
      !counts || findings.some((f) => f.level === "error") || !summary;
    return (
      <div className={ui.stack}>
        {summary ? (
          <>
            <h2 className={ui.h2}>
              {existing
                ? `Updates: ${existing.title} (${statusLabel(existing)})`
                : `New course: ${summary.title}`}
            </h2>
            {summary.kind === "short_course" ? (
              <p className={ui.muted}>
                {summary.ref}{" "}
                <span className={clsx(ui.chip, styles.kindChip)}>Short course</span>{" "}
                {summary.modules} modules · {summary.sections} lessons ·{" "}
                {summary.checkQuestions} lesson questions
                {summary.finalExam
                  ? ` · final exam: ${summary.finalExam.questions} of ${summary.finalExam.bank} questions, pass ${summary.finalExam.passMarkPercent}%, ${summary.finalExam.maxAttempts} attempts${summary.finalExam.timeLimitMinutes ? `, ${summary.finalExam.timeLimitMinutes} minutes` : ""}`
                  : ""}
              </p>
            ) : (
              <p className={ui.muted}>
                {summary.ref} · curriculum {summary.curriculumCode} · NQF{" "}
                {summary.nqfLevel} · {summary.modulesBuilt} of {summary.modules}{" "}
                modules built · {summary.sections} sections ·{" "}
                {summary.checkQuestions + summary.bankQuestions} questions ·{" "}
                {summary.briefs} practical briefs
              </p>
            )}
          </>
        ) : (
          <h2 className={ui.h2}>This package can&apos;t be read</h2>
        )}

        {counts ? (
          <>
            <CountsTable counts={counts} shortCourse={summary?.kind === "short_course"} />
            <p className={ui.hint}>
              Waiting for review after import: {counts.sectionTexts.newVersions}{" "}
              new lesson text version(s), {counts.questions.newVersions} new
              question version(s). Kept LMS edits: {counts.keptLmsEdits}
              {counts.conflicts ? ` (${counts.conflicts} also changed in the package)` : ""}.
            </p>
          </>
        ) : null}

        <Findings findings={findings} />

        <p className={ui.hint}>Nothing has been saved yet.</p>
        <div className={ui.row}>
          <SubmitButton
            type="button"
            className={ui.button}
            pending={pending}
            disabled={blocked}
            onClick={() => send("import")}
          >
            {pending ? "Saving…" : existing ? "Save update as draft" : "Save as draft"}
          </SubmitButton>
          <button
            type="button"
            className={ui.secondary}
            onClick={reset}
            disabled={pending}
          >
            Discard and import again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={ui.stack}>
      {state.error ? (
        <Alert tone="error" role="alert">
          {state.error}
        </Alert>
      ) : null}
      <p>
        Choose the course folder Claude produced (for example
        SP-220373-js-programmer), or a .zip of it.
      </p>
      <div className={ui.row}>
        <label className={ui.secondary}>
          Choose folder
          <input
            ref={folderRef}
            type="file"
            className={ui.srOnly}
            onChange={onFolder}
            // Folder picking (all current browsers); not in React's types.
            {...{ webkitdirectory: "", directory: "" }}
          />
        </label>
        <label className={ui.secondary}>
          Choose .zip
          <input
            ref={zipRef}
            type="file"
            accept=".zip,application/zip"
            className={ui.srOnly}
            onChange={onZip}
          />
        </label>
      </div>
      {picked ? (
        <p>
          <strong>{picked.name}</strong>
          {picked.files ? ` · ${picked.files} files` : ""}
        </p>
      ) : null}
      <div>
        <SubmitButton
          type="button"
          className={ui.button}
          pending={pending}
          disabled={!picked}
          onClick={() => send("check")}
        >
          {pending ? "Checking…" : "Check package"}
        </SubmitButton>
      </div>
      <PackageHelp />
    </div>
  );
}
