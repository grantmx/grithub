"use client";

import { useState } from "react";
import { Dialog, DialogActions } from "@/components/Dialog";
import { Icon } from "@/components/Icon";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";

export type KnowledgeModuleOption = { id: string; label: string };

/**
 * "Add assessment" at the top right of Admin → Assessments, in line with the
 * heading (design.md §14, 2026-12-22): the form opens in a dialog. Creating
 * the draft takes the admin to its setup page; an error comes back as a
 * banner on this page.
 */
export function NewAssessmentDialog({
  modules,
  createAction,
}: {
  modules: KnowledgeModuleOption[];
  createAction: (form: FormData) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const none = modules.length === 0;
  return (
    <>
      <button
        type="button"
        className={ui.button}
        onClick={() => setOpen(true)}
        disabled={none}
        aria-describedby={none ? "assessment-needs-module" : undefined}
        style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}
      >
        <Icon name="add" size={20} />
        Add assessment
      </button>
      {none ? (
        <span id="assessment-needs-module" className={ui.srOnly}>
          Add a knowledge module to a course first.
        </span>
      ) : null}
      {open ? (
        <Dialog title="Add assessment" onClose={() => setOpen(false)}>
          <form action={createAction} className={ui.stack}>
            <div className={ui.field}>
              <label htmlFor="moduleId" className={ui.label}>
                Knowledge module
              </label>
              <select id="moduleId" name="moduleId" className={ui.select} required autoFocus>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={ui.field}>
              <label htmlFor="title" className={ui.label}>
                Title
              </label>
              <input placeholder=" " id="title" name="title" className={ui.input} required maxLength={200} />
            </div>
            <fieldset className={ui.field} style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className={ui.label}>Type</legend>
              <label className={ui.checkbox}>
                <input type="radio" name="kind" value="formative" defaultChecked /> Formative (practice: instant
                score and answers)
              </label>
              <label className={ui.checkbox}>
                <input type="radio" name="kind" value="summative" /> Summative (assessment day, assessor decides,
                moderated)
              </label>
            </fieldset>
            <div className={ui.row}>
              <div className={ui.field}>
                <label htmlFor="passMarkPercent" className={ui.label}>
                  Pass mark %
                </label>
                <input
                  placeholder=" "
                  id="passMarkPercent"
                  name="passMarkPercent"
                  type="number"
                  min={0}
                  max={100}
                  defaultValue={60}
                  className={ui.input}
                  required
                />
              </div>
              <div className={ui.field}>
                <label htmlFor="timeLimitMinutes" className={ui.label}>
                  Time limit (min)
                </label>
                <input
                  id="timeLimitMinutes"
                  name="timeLimitMinutes"
                  type="number"
                  min={1}
                  max={600}
                  className={ui.input}
                  placeholder="None"
                />
              </div>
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
                  placeholder="Default"
                />
              </div>
            </div>
            <p className={ui.hint}>Default attempts: summative 2 (1 + 1 reassessment), formative 3.</p>
            <DialogActions>
              <button type="button" className={ui.secondary} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <SubmitButton type="submit" className={ui.button}>
                Create draft
              </SubmitButton>
            </DialogActions>
          </form>
        </Dialog>
      ) : null}
    </>
  );
}
