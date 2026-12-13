"use client";

import { useActionState, useState } from "react";
import { type PlaceState, giveToSomeoneElseAction, resendClaimAction } from "@/app/(learn)/order-actions";
import { Alert } from "@/components/Alert";
import { Dialog, DialogActions } from "@/components/Dialog";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import { PERSON_EMAIL_MAX, PERSON_NAME_MAX } from "@/lib/checkout";
import styles from "./orders.module.css";

/**
 * Resend email and Give to someone else for one person on the buyer's order
 * (design.md §14, 2026-12-13, phase 3). Giving away stops the old link at
 * once; the old person isn't emailed.
 */
export function PersonActions({
  orderId,
  recipientId,
  name,
  canResend,
  canGive,
}: {
  orderId: string;
  recipientId: string;
  name: string;
  canResend: boolean;
  canGive: boolean;
}) {
  const [resent, resend, resending] = useActionState<PlaceState, FormData>(resendClaimAction, {});
  const [given, give, giving] = useActionState<PlaceState, FormData>(giveToSomeoneElseAction, {});
  const [open, setOpen] = useState(false);
  const note = resent.error ?? resent.success;
  return (
    <>
      {note ? (
        <Alert role={resent.error ? "alert" : "status"} tone={resent.error ? "error" : "success"}>
          {note}
        </Alert>
      ) : null}
      {given.success ? (
        <Alert role="status" tone="success">
          {given.success}
        </Alert>
      ) : null}
      <div className={styles.personActions}>
        {canResend ? (
          <form action={resend}>
            <input type="hidden" name="orderId" value={orderId} />
            <input type="hidden" name="recipientId" value={recipientId} />
            <SubmitButton type="submit" className={ui.secondary} disabled={resending}>
              {resending ? "Sending…" : "Resend email"}
            </SubmitButton>
          </form>
        ) : null}
        {canGive && !given.success ? (
          <button type="button" className={ui.secondary} onClick={() => setOpen(true)}>
            Give to someone else
          </button>
        ) : null}
      </div>
      {open && !given.success ? (
        <Dialog title="Give to someone else" onClose={() => setOpen(false)}>
          <form action={give} className={ui.stack}>
            {given.error ? (
              <Alert role="alert" tone="error">
                {given.error}
              </Alert>
            ) : null}
            <p>
              {name}&apos;s unclaimed places go to the person you add here, and we email them a link to claim. The link we
              sent {name} stops working; we don&apos;t email {name}.
            </p>
            <input type="hidden" name="orderId" value={orderId} />
            <input type="hidden" name="recipientId" value={recipientId} />
            <div className={ui.field}>
              <label className={ui.label} htmlFor={`give-name-${recipientId}`}>
                Name
              </label>
              <input
                id={`give-name-${recipientId}`}
                name="name"
                className={ui.input}
                placeholder=" "
                maxLength={PERSON_NAME_MAX}
                autoComplete="off"
                required
                autoFocus
              />
            </div>
            <div className={ui.field}>
              <label className={ui.label} htmlFor={`give-email-${recipientId}`}>
                Email
              </label>
              <input
                id={`give-email-${recipientId}`}
                name="email"
                type="email"
                className={ui.input}
                placeholder=" "
                maxLength={PERSON_EMAIL_MAX}
                autoComplete="off"
                required
              />
            </div>
            <DialogActions>
              <button type="button" className={ui.secondary} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <SubmitButton type="submit" className={ui.button} disabled={giving}>
                {giving ? "Sending…" : "Give and send email"}
              </SubmitButton>
            </DialogActions>
          </form>
        </Dialog>
      ) : null}
    </>
  );
}
