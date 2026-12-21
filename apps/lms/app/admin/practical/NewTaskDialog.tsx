"use client";

import { useState } from "react";
import { Dialog, DialogActions } from "@/components/Dialog";
import { Icon } from "@/components/Icon";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";

export type ModuleOption = { id: string; label: string };

/**
 * "New practical task" at the top right of Admin → Practical tasks, in line
 * with the heading (design.md §14, 2026-12-21): the form opens in a dialog.
 * Creating the draft takes the admin to the task's setup page; an error comes
 * back as a banner on this page.
 */
export function NewTaskDialog({
  modules,
  createAction,
}: {
  modules: ModuleOption[];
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
        aria-describedby={none ? "task-needs-module" : undefined}
        style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}
      >
        <Icon name="add" size={20} />
        New practical task
      </button>
      {none ? (
        <span id="task-needs-module" className={ui.srOnly}>
          Add a practical module to a course first.
        </span>
      ) : null}
      {open ? (
        <Dialog title="New practical task" onClose={() => setOpen(false)}>
          <form action={createAction} className={ui.stack}>
            <div className={ui.field}>
              <label htmlFor="moduleId" className={ui.label}>
                Practical module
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
                Every variant of this task is tagged to this component and shares the same criteria.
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
            <fieldset className={ui.field} style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className={ui.label}>How it is assessed</legend>
              <label className={ui.checkbox}>
                <input type="radio" name="mode" value="submission" defaultChecked /> Learner submits
                evidence (files and links)
              </label>
              <label className={ui.checkbox}>
                <input type="radio" name="mode" value="observed" /> Assessor observes on an
                assessment day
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
