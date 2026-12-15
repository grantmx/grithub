"use client";

import { useActionState, useState } from "react";
import { Alert } from "@/components/Alert";
import { Dialog, DialogActions } from "@/components/Dialog";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import type { FormState } from "../actions";
import { moveToGroupAction, reassignFacilitatorAction } from "../monthly-actions";

type LaterGroup = { cohortId: string; name: string; startsOn: string; learners: number; cap: number; full: boolean };

/** A dialog whose form action closes it on success. */
function useDialogAction(run: (prev: FormState, form: FormData) => Promise<FormState>) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (prev: FormState, form: FormData) => {
    const next = await run(prev, form);
    if (next.success) setOpen(false);
    return next;
  }, {});
  return { open, setOpen, state, action, pending };
}

/**
 * Admin → People, a learner in a monthly group (ADR-025, design.md §14
 * 2026-12-15): move them to a later group. They start the course afresh there.
 */
export function MoveToGroupDialog({ enrolmentId, name, groups }: { enrolmentId: string; name: string; groups: LaterGroup[] }) {
  const { open, setOpen, state, action, pending } = useDialogAction(moveToGroupAction);
  const choices = groups.filter((g) => !g.full);
  return (
    <>
      <button type="button" className={ui.textButton} onClick={() => setOpen(true)}>
        Move to a later group…
      </button>
      {open ? (
        <Dialog title={`Move ${name} to a later group`} onClose={() => setOpen(false)}>
          <form action={action} className={ui.stack}>
            {state.error ? (
              <Alert role="alert" tone="error">
                {state.error}
              </Alert>
            ) : null}
            <input type="hidden" name="enrolmentId" value={enrolmentId} />
            {choices.length === 0 ? (
              <p>Every later group is full or not set up yet.</p>
            ) : (
              <div className={ui.field}>
                <label className={ui.label} htmlFor={`move-${enrolmentId}`}>
                  Group
                </label>
                <select id={`move-${enrolmentId}`} name="cohortId" className={ui.select} required>
                  {groups.map((g) => (
                    <option key={g.cohortId} value={g.cohortId} disabled={g.full}>
                      {g.name} ({g.learners} / {g.cap}
                      {g.full ? ", full" : ""})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <p className={ui.hint} style={{ margin: 0 }}>
              They start the course again from the beginning in the new group. Their work in this group is kept on record.
            </p>
            <DialogActions>
              <button type="button" className={ui.secondary} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <SubmitButton type="submit" className={ui.button} disabled={pending || choices.length === 0}>
                {pending ? "Moving…" : "Move"}
              </SubmitButton>
            </DialogActions>
          </form>
        </Dialog>
      ) : state.success ? (
        <span role="status" className={ui.statusOk}>
          ✓ {state.success}
        </span>
      ) : null}
    </>
  );
}

/** Admin → People: give a learner another of the group's facilitators (20 each at most). */
export function ChangeFacilitatorDialog({
  enrolmentId,
  name,
  current,
  facilitators,
}: {
  enrolmentId: string;
  name: string;
  current: string | null;
  facilitators: { userId: string; name: string; learners: number }[];
}) {
  const { open, setOpen, state, action, pending } = useDialogAction(reassignFacilitatorAction);
  return (
    <>
      <button type="button" className={ui.textButton} onClick={() => setOpen(true)}>
        Change facilitator…
      </button>
      {open ? (
        <Dialog title={`Facilitator for ${name}`} onClose={() => setOpen(false)}>
          <form action={action} className={ui.stack}>
            {state.error ? (
              <Alert role="alert" tone="error">
                {state.error}
              </Alert>
            ) : null}
            <input type="hidden" name="enrolmentId" value={enrolmentId} />
            <div className={ui.field}>
              <label className={ui.label} htmlFor={`fac-${enrolmentId}`}>
                Facilitator
              </label>
              <select id={`fac-${enrolmentId}`} name="facilitatorId" className={ui.select} defaultValue={current ?? ""} required>
                {facilitators.map((f) => (
                  <option key={f.userId} value={f.userId}>
                    {f.name} ({f.learners} / 20)
                  </option>
                ))}
              </select>
            </div>
            <DialogActions>
              <button type="button" className={ui.secondary} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <SubmitButton type="submit" className={ui.button} disabled={pending}>
                {pending ? "Saving…" : "Save"}
              </SubmitButton>
            </DialogActions>
          </form>
        </Dialog>
      ) : null}
    </>
  );
}
