"use client";

import { type ChangeEvent, useRef, useState, useTransition } from "react";
import { zipSync } from "fflate";
import { PublishCourseForm } from "@/app/admin/courses/CourseForms";
import ui from "@/components/ui.module.css";
import type { Finding } from "@/lib/contentImport/text";
import type { EntityCount } from "@/lib/server/contentImport";
import {
  type ImportState,
  checkPackageAction,
  importPackageAction,
} from "./actions";

type Picked = { name: string; files: number; zip: Blob };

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
}: {
  counts: NonNullable<Extract<ImportState, { stage: "checked" }>["counts"]>;
}) {
  const rows: [string, EntityCount][] = [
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
  const [picked, setPicked] = useState<Picked | null>(null);
  const [state, setState] = useState<ImportState>({ stage: "upload" });
  const [pending, start] = useTransition();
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

  const send = (action: typeof checkPackageAction) => {
    if (!picked) return;
    const form = new FormData();
    form.set("package", picked.zip, "package.zip");
    start(async () => setState(await action(form)));
  };

  if (state.stage === "done") {
    const { summary, existing, counts } = state;
    const listed = existing?.status === "active" && !existing.archived;
    return (
      <div className={ui.stack}>
        <p className={ui.bannerSuccess} role="status">
          {existing ? "Updated" : "Imported"} {summary.title}. Everything new or
          changed is a draft until an assessor and a moderator approve it.
          {counts.keptLmsEdits > 0
            ? ` ${counts.keptLmsEdits} item(s) edited in the LMS were kept.`
            : ""}
        </p>
        <p>
          <a href="/staff/content-review">Open Content review</a>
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
                topicId: null,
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
            <p className={ui.muted}>
              {summary.ref} · curriculum {summary.curriculumCode} · NQF{" "}
              {summary.nqfLevel} · {summary.modulesBuilt} of {summary.modules}{" "}
              modules built · {summary.sections} sections ·{" "}
              {summary.checkQuestions + summary.bankQuestions} questions ·{" "}
              {summary.briefs} practical briefs
            </p>
          </>
        ) : (
          <h2 className={ui.h2}>This package can&apos;t be read</h2>
        )}

        {counts ? (
          <>
            <CountsTable counts={counts} />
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
          <button
            type="button"
            className={ui.button}
            disabled={blocked || pending}
            onClick={() => send(importPackageAction)}
          >
            {pending ? "Importing…" : existing ? "Import update" : "Import"}
          </button>
          <button
            type="button"
            className={ui.secondary}
            onClick={reset}
            disabled={pending}
          >
            Choose another package
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={ui.stack}>
      {state.error ? (
        <p className={ui.bannerError} role="alert">
          {state.error}
        </p>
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
        <button
          type="button"
          className={ui.button}
          disabled={!picked || pending}
          onClick={() => send(checkPackageAction)}
        >
          {pending ? "Checking…" : "Check package"}
        </button>
      </div>
    </div>
  );
}
