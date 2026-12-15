"use client";

import { useActionState, useState } from "react";
import { Alert } from "@/components/Alert";
import { Dialog, DialogActions } from "@/components/Dialog";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import { deferAction } from "@/app/(learn)/group-actions";
import { formatGroupDate } from "@/lib/intake";

/**
 * "Start in a later month" (ADR-025, design.md §14 2026-12-15): a learner in a
 * monthly group may move themselves to one of the next 2 groups with space,
 * until 14 days after their start. They start the course again there.
 */
export function DeferDialog({
  qualificationId,
  closesOn,
  groups,
}: {
  qualificationId: string;
  closesOn: string;
  groups: { cohortId: string; name: string; startsOn: string; full: boolean }[];
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(deferAction, {});
  const choices = groups.filter((g) => !g.full);
  if (state.success) {
    return (
      <Alert role="status" tone="success" stay>
        {state.success}
      </Alert>
    );
  }
  return (
    <>
      <p style={{ margin: 0 }}>
        <button type="button" className={ui.textButton} onClick={() => setOpen(true)}>
          Start in a later month
        </button>{" "}
        <span className={ui.hint}>(until {formatGroupDate(closesOn)})</span>
      </p>
      {open ? (
        <Dialog title="Start in a later month" onClose={() => setOpen(false)}>
          <form action={action} className={ui.stack}>
            {state.error ? (
              <Alert role="alert" tone="error">
                {state.error}
              </Alert>
            ) : null}
            <input type="hidden" name="qualificationId" value={qualificationId} />
            {choices.length === 0 ? (
              <p>The next groups are full. Ask us for help and we&apos;ll find you a place.</p>
            ) : (
              <fieldset className={ui.stack} style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className={ui.label}>Choose your new start</legend>
                {groups.map((g, i) => (
                  <label key={g.cohortId} className={ui.row} style={{ gap: "var(--space-2)" }}>
                    <input type="radio" name="cohortId" value={g.cohortId} disabled={g.full} defaultChecked={i === groups.findIndex((x) => !x.full)} required />
                    {formatGroupDate(g.startsOn)}
                    {g.full ? " (full)" : ""}
                  </label>
                ))}
              </fieldset>
            )}
            <p className={ui.hint} style={{ margin: 0 }}>
              You&apos;ll start the course again from the beginning in the new group.
            </p>
            <DialogActions>
              <button type="button" className={ui.secondary} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <SubmitButton type="submit" className={ui.button} disabled={pending || choices.length === 0}>
                {pending ? "Moving…" : "Move my start date"}
              </SubmitButton>
            </DialogActions>
          </form>
        </Dialog>
      ) : null}
    </>
  );
}
