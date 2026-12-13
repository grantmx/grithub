"use client";

import { useActionState, useState } from "react";
import { Alert } from "@/components/Alert";
import { Dialog, DialogActions } from "@/components/Dialog";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import { PERSON_EMAIL_MAX, PERSON_NAME_MAX } from "@/lib/checkout";
import { type MoveState, movePlaceAction } from "./actions";

/**
 * Move a claimed place to someone else (design.md §14, 2026-12-13, phase 3):
 * name, email and a reason. The holder's enrolment from it is withdrawn
 * (progress kept); the holder isn't emailed; the new person gets a claim link.
 */
export function MoveDialog({ seatId, course, holder }: { seatId: string; course: string; holder: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<MoveState, FormData>(movePlaceAction, {});
  if (state.success) {
    return (
      <Alert role="status" tone="success" stay>
        {state.success}
      </Alert>
    );
  }
  return (
    <>
      <button type="button" className={ui.textButton} onClick={() => setOpen(true)} aria-label={`Move ${holder}'s place on ${course}`}>
        Move
      </button>
      {open ? (
        <Dialog title={`Move ${holder}'s place on ${course}?`} onClose={() => setOpen(false)}>
          <form action={action} className={ui.stack}>
            {state.error ? (
              <Alert role="alert" tone="error">
                {state.error}
              </Alert>
            ) : null}
            <p>
              {holder}&apos;s enrolment from this place is withdrawn (their progress is kept) and we don&apos;t email them.
              The new person gets a link to claim it.
            </p>
            <input type="hidden" name="seatId" value={seatId} />
            <div className={ui.field}>
              <label className={ui.label} htmlFor={`move-name-${seatId}`}>
                New person&apos;s name
              </label>
              <input id={`move-name-${seatId}`} name="name" className={ui.input} placeholder=" " maxLength={PERSON_NAME_MAX} required autoFocus />
            </div>
            <div className={ui.field}>
              <label className={ui.label} htmlFor={`move-email-${seatId}`}>
                Their email
              </label>
              <input id={`move-email-${seatId}`} name="email" type="email" className={ui.input} placeholder=" " maxLength={PERSON_EMAIL_MAX} required />
            </div>
            <div className={ui.field}>
              <label className={ui.label} htmlFor={`move-reason-${seatId}`}>
                Reason
              </label>
              <textarea id={`move-reason-${seatId}`} name="reason" className={ui.textarea} placeholder=" " minLength={3} maxLength={500} required />
            </div>
            <DialogActions>
              <button type="button" className={ui.secondary} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <SubmitButton type="submit" className={ui.danger} disabled={pending}>
                {pending ? "Moving…" : "Move place"}
              </SubmitButton>
            </DialogActions>
          </form>
        </Dialog>
      ) : null}
    </>
  );
}
