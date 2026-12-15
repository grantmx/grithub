"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Dialog, DialogActions } from "@/components/Dialog";
import ui from "@/components/ui.module.css";
import type { ImportRow } from "@/lib/csv";
import {
  type FormState,
  type ImportState,
  confirmImportAction,
  createCohortAction,
  inviteLearnerAction,
  previewImportAction,
  startRecoveryAction,
  updateCohortAction,
} from "./actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";

function Status({ state }: { state: FormState }) {
  if (state.error) {
    return (
      <Alert role="alert" tone="error">
        {state.error}
      </Alert>
    );
  }
  if (state.success) {
    return (
      <Alert role="status" tone="success">
        {state.success}
      </Alert>
    );
  }
  return null;
}

/**
 * Admin → Cohorts: "Create a cohort" opens this form in a dialog
 * (design.md §14, 2026-12-06). On success the dialog closes and the page
 * shows "Cohort created."
 */
export function CreateCohortDialog({
  qualifications,
}: {
  qualifications: { id: string; title: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className={ui.button}
        onClick={() => {
          setDone(null);
          setOpen(true);
        }}
        disabled={qualifications.length === 0}
        aria-describedby={qualifications.length === 0 ? "cohort-needs-course" : undefined}
      >
        Create a cohort
      </button>
      {qualifications.length === 0 ? (
        <span id="cohort-needs-course" className={ui.srOnly}>
          Add a course first.
        </span>
      ) : null}
      {done ? (
        // Full width, so it wraps below the heading row.
        <Alert role="status" tone="success" style={{ flexBasis: "100%", margin: 0 }}>
          {done}
        </Alert>
      ) : null}
      {open ? (
        <Dialog title="Create a cohort" onClose={() => setOpen(false)}>
          <CreateCohortForm
            qualifications={qualifications}
            onCancel={() => setOpen(false)}
            onDone={(message) => {
              setOpen(false);
              setDone(message);
            }}
          />
        </Dialog>
      ) : null}
    </>
  );
}

function CreateCohortForm({
  qualifications,
  onCancel,
  onDone,
}: {
  qualifications: { id: string; title: string }[];
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(createCohortAction, {});
  useEffect(() => {
    if (state.success) onDone(state.success);
  }, [state, onDone]);
  return (
    <form action={action} className={ui.stack}>
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      <div className={ui.field}>
        <label className={ui.label} htmlFor="qualificationId">
          Course
        </label>
        <select
          id="qualificationId"
          name="qualificationId"
          className={ui.select}
          required
        >
          {qualifications.map((q) => (
            <option key={q.id} value={q.id}>
              {q.title}
            </option>
          ))}
        </select>
      </div>
      <div className={ui.field}>
        <label className={ui.label} htmlFor="name">
          Cohort name
        </label>
        <input
          placeholder=" "
          id="name"
          name="name"
          className={ui.input}
          maxLength={120}
          required
          autoFocus
        />
      </div>
      <div className={ui.row}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="startsOn">
            Starts
          </label>
          <input
            id="startsOn"
            name="startsOn"
            type="date"
            className={ui.input}
            required
          />
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="endsOn">
            Ends
          </label>
          <input
            id="endsOn"
            name="endsOn"
            type="date"
            className={ui.input}
            required
          />
        </div>
      </div>
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          {pending ? "Creating…" : "Create cohort"}
        </SubmitButton>
      </DialogActions>
    </form>
  );
}

export type EditableCohort = {
  id: string;
  name: string;
  qualificationTitle: string;
  startsOn: string;
  endsOn: string | null;
  openEnrolment: boolean;
  eisaOn: string | null;
  assessmentCentreId: string | null;
  moderationRatePercent: number;
};

/**
 * Admin → Cohorts: "Edit" on a row opens the cohort's details in a dialog,
 * like "Create a cohort" (design.md §14, 2026-12-15). The moderation rate
 * moved here from the table.
 */
export function EditCohortDialog({
  cohort,
  centres,
}: {
  cohort: EditableCohort;
  centres: { id: string; code: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className={ui.textButton}
        onClick={() => {
          setDone(null);
          setOpen(true);
        }}
        aria-label={`Edit ${cohort.name}`}
      >
        Edit
      </button>
      {done ? (
        <span role="status" className={ui.statusOk}>
          {" "}
          ✓ {done}
        </span>
      ) : null}
      {open ? (
        <Dialog title={`Edit ${cohort.name}`} onClose={() => setOpen(false)}>
          <EditCohortForm
            cohort={cohort}
            centres={centres}
            onCancel={() => setOpen(false)}
            onDone={(message) => {
              setOpen(false);
              setDone(message);
            }}
          />
        </Dialog>
      ) : null}
    </>
  );
}

function EditCohortForm({
  cohort,
  centres,
  onCancel,
  onDone,
}: {
  cohort: EditableCohort;
  centres: { id: string; code: string; name: string }[];
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(updateCohortAction, {});
  useEffect(() => {
    if (state.success) onDone(state.success);
  }, [state, onDone]);
  const f = (name: string) => `${name}-${cohort.id}`;
  return (
    <form action={action} className={ui.stack}>
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      <input type="hidden" name="cohortId" value={cohort.id} />
      <p className={ui.muted} style={{ margin: 0 }}>
        Course: {cohort.qualificationTitle}
      </p>
      <div className={ui.field}>
        <label className={ui.label} htmlFor={f("name")}>
          Cohort name
        </label>
        <input
          placeholder=" "
          id={f("name")}
          name="name"
          className={ui.input}
          maxLength={120}
          defaultValue={cohort.name}
          required
          autoFocus
        />
      </div>
      <div className={ui.row}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor={f("startsOn")}>
            Starts
          </label>
          <input
            id={f("startsOn")}
            name="startsOn"
            type="date"
            className={ui.input}
            defaultValue={cohort.startsOn}
            required
          />
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor={f("endsOn")}>
            Ends{cohort.openEnrolment ? " (optional for an open cohort)" : ""}
          </label>
          <input
            id={f("endsOn")}
            name="endsOn"
            type="date"
            className={ui.input}
            defaultValue={cohort.endsOn ?? ""}
            required={!cohort.openEnrolment}
          />
        </div>
      </div>
      <div className={ui.row}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor={f("eisaOn")}>
            EISA date (optional)
          </label>
          <input
            id={f("eisaOn")}
            name="eisaOn"
            type="date"
            className={ui.input}
            defaultValue={cohort.eisaOn ?? ""}
          />
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor={f("centre")}>
            Assessment centre
          </label>
          <select
            id={f("centre")}
            name="assessmentCentreId"
            className={ui.select}
            defaultValue={cohort.assessmentCentreId ?? ""}
            aria-describedby={centres.length === 0 ? f("no-centres") : undefined}
          >
            <option value="">Not set</option>
            {centres.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
          {centres.length === 0 ? (
            <span id={f("no-centres")} className={ui.hint}>
              No assessment centres have been added yet.
            </span>
          ) : null}
        </div>
      </div>
      <div className={ui.field}>
        <label className={ui.label} htmlFor={f("percent")}>
          Moderation rate (%)
        </label>
        <input
          placeholder=" "
          id={f("percent")}
          name="percent"
          type="number"
          min={1}
          max={100}
          step={1}
          defaultValue={cohort.moderationRatePercent}
          className={ui.input}
          style={{ width: "8rem" }}
          aria-describedby={f("percent-hint")}
          required
        />
        <span id={f("percent-hint")} className={ui.hint}>
          The minimum share of each assessment&apos;s decisions the moderator must check before results are released.
        </span>
      </div>
      <p className={ui.hint} style={{ margin: 0 }}>
        If you change the start, end or EISA date, learners in this cohort get an announcement listing the new dates.
      </p>
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          {pending ? "Saving…" : "Save changes"}
        </SubmitButton>
      </DialogActions>
    </form>
  );
}

export function InviteLearnerForm({ cohortId }: { cohortId: string }) {
  const [state, action, pending] = useActionState(inviteLearnerAction, {});
  return (
    <form action={action} className={ui.stack} style={{ maxWidth: "57.6rem" }}>
      <Status state={state} />
      <input type="hidden" name="cohortId" value={cohortId} />
      <div className={ui.field}>
        <label className={ui.label} htmlFor="name">
          Full name
        </label>
        <input
          placeholder=" "
          id="name"
          name="name"
          className={ui.input}
          maxLength={120}
          required
          autoComplete="off"
        />
      </div>
      <div className={ui.field}>
        <label className={ui.label} htmlFor="email">
          Email
        </label>
        <input
          placeholder=" "
          id="email"
          name="email"
          type="email"
          className={ui.input}
          required
          autoComplete="off"
        />
      </div>
      <div>
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          Send invitation
        </SubmitButton>
      </div>
    </form>
  );
}

/**
 * CSV import (design-gate decision: validate, preview, then confirm).
 * The file is read in the browser and sent as text; nothing is saved
 * until the admin confirms, and only valid rows are imported.
 */
export function ImportLearners({
  cohortId,
  cohortName,
}: {
  cohortId: string;
  cohortName: string;
}) {
  const [state, setState] = useState<ImportState>({ stage: "upload" });
  const [csv, setCsv] = useState("");
  const [pending, setPending] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setCsv(await file.text());
  }

  async function preview() {
    setPending(true);
    try {
      setState(await previewImportAction(cohortId, csv));
    } finally {
      setPending(false);
    }
  }

  async function confirm(text: string) {
    setPending(true);
    try {
      setState(await confirmImportAction(cohortId, text));
    } finally {
      setPending(false);
    }
  }

  if (state.stage === "done") {
    return (
      <div className={ui.stack}>
        <Alert role="status" tone="success" stay>
          Imported {state.imported} learner{state.imported === 1 ? "" : "s"}{" "}
          into {cohortName}; {state.invited} invitation
          {state.invited === 1 ? "" : "s"} sent. {state.skipped} row
          {state.skipped === 1 ? "" : "s"} skipped.
        </Alert>
        <Link className={ui.secondary} href={`/admin/people?cohort=${cohortId}`}>
          Back to people
        </Link>
      </div>
    );
  }

  if (state.stage === "preview") {
    const ready = state.rows.filter((r) => r.status.ok).length;
    const errors = state.rows.length - ready;
    return (
      <div className={ui.stack}>
        <p>
          <strong>{ready} ready</strong> · {errors} with errors
        </p>
        <PreviewTable rows={state.rows} />
        <div className={ui.row}>
          <button
            type="button"
            className={ui.secondary}
            onClick={() => setState({ stage: "upload" })}
          >
            Cancel
          </button>
          <SubmitButton
            type="button"
            className={ui.button}
            pending={pending}
            disabled={ready === 0}
            onClick={() => confirm(state.csv)}
          >
            Import {ready} learner{ready === 1 ? "" : "s"} and send invites
          </SubmitButton>
        </div>
      </div>
    );
  }

  return (
    <div className={ui.stack} style={{ maxWidth: "76.8rem" }}>
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      <p className={ui.hint}>
        CSV with a header row containing <code>name</code> and{" "}
        <code>email</code>. Up to 500 learners, 200 KB.
      </p>
      <div className={ui.field}>
        <label className={ui.label} htmlFor="csvFile">
          Choose a CSV file
        </label>
        <input
          id="csvFile"
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
      </div>
      <div className={ui.field}>
        <label className={ui.label} htmlFor="csvText">
          …or paste the CSV
        </label>
        <textarea
          placeholder=" "
          id="csvText"
          className={ui.textarea}
          value={csv}
          onChange={(e) => setCsv(e.target.value)}
          spellCheck={false}
        />
      </div>
      <div>
        <SubmitButton
          type="button"
          className={ui.button}
          pending={pending}
          disabled={!csv.trim()}
          onClick={preview}
        >
          Check file
        </SubmitButton>
      </div>
    </div>
  );
}

function PreviewTable({ rows }: { rows: ImportRow[] }) {
  return (
    <div className={ui.tableWrap}>
      <table className={ui.table}>
        <thead>
          <tr>
            <th scope="col">Row</th>
            <th scope="col">Name</th>
            <th scope="col">Email</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.row}>
              <td>{r.row}</td>
              <td>{r.name || <span className={ui.muted}>(blank)</span>}</td>
              <td>{r.email || <span className={ui.muted}>(blank)</span>}</td>
              <td className={r.status.ok ? ui.statusOk : ui.statusBad}>
                {r.status.ok ? "✓ Ready" : `✗ ${r.status.error}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RecoveryForm({
  userId,
  methods,
}: {
  userId: string;
  methods: { value: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(startRecoveryAction, {});
  if (state.success) return <Status state={state} />;
  return (
    <form action={action} className={ui.stack} style={{ maxWidth: "57.6rem" }}>
      <Status state={state} />
      <input type="hidden" name="userId" value={userId} />
      <fieldset
        className={ui.stack}
        style={{ border: 0, padding: 0, margin: 0 }}
      >
        <legend className={ui.label}>
          How did you verify this person&apos;s identity?
        </legend>
        {methods.map((m) => (
          <label key={m.value} className={ui.checkbox}>
            <input
              type="radio"
              name="verificationMethod"
              value={m.value}
              required
            />
            <span>{m.label}</span>
          </label>
        ))}
      </fieldset>
      <div className={ui.field}>
        <label className={ui.label} htmlFor="reason">
          Reason
        </label>
        <textarea
          placeholder=" "
          id="reason"
          name="reason"
          className={ui.input}
          minLength={5}
          maxLength={500}
          required
          rows={3}
        />
        <p className={ui.hint}>
          For example: &quot;Phone lost; verified in person at the hub.&quot;
          Saved in the audit log.
        </p>
      </div>
      <Alert tone="info">
        This revokes <strong>all</strong> of their passkeys, signs them out
        everywhere, and emails a single-use recovery link that expires in 30
        minutes.
      </Alert>
      <div>
        <SubmitButton type="submit" className={ui.danger} disabled={pending}>
          Start recovery
        </SubmitButton>
      </div>
    </form>
  );
}
