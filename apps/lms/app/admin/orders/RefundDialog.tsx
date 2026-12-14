"use client";

import { useActionState, useState } from "react";
import { Alert } from "@/components/Alert";
import { Dialog, DialogActions } from "@/components/Dialog";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import { type RefundState, markRefundedAction } from "./actions";

/**
 * Mark refunded (design.md §14, 2026-12-13): whole order only, after the
 * money was refunded in Paystack. A confirm dialog asks for a short reason.
 */
export function RefundDialog({
  orderId,
  reference,
  amount,
  withdraws,
  receiptNumber,
}: {
  orderId: string;
  reference: string;
  amount: string;
  /** e.g. "1 enrolment and 1 seat" */
  withdraws: string;
  /** PIM's receipt, which the refund doesn't touch (phase 4). */
  receiptNumber: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<RefundState, FormData>(markRefundedAction, {});
  if (state.success) {
    return (
      <Alert role="status" tone="success" stay>
        {state.success}
      </Alert>
    );
  }
  return (
    <>
      <button type="button" className={ui.danger} onClick={() => setOpen(true)}>
        Mark refunded
      </button>
      {open ? (
        <Dialog title={`Mark ${reference} refunded?`} onClose={() => setOpen(false)}>
          <form action={action} className={ui.stack}>
            {state.error ? (
              <Alert role="alert" tone="error">
                {state.error}
              </Alert>
            ) : null}
            <p>
              First refund {amount} in the Paystack dashboard. Marking it refunded here withdraws {withdraws}. Their
              progress is kept if they buy again.
            </p>
            {receiptNumber ? <p>Also cancel receipt {receiptNumber} in Please Invoice Me.</p> : null}
            <input type="hidden" name="orderId" value={orderId} />
            <div className={ui.field}>
              <label className={ui.label} htmlFor="reason">
                Reason
              </label>
              <textarea
                id="reason"
                name="reason"
                className={ui.textarea}
                placeholder=" "
                minLength={3}
                maxLength={500}
                required
                autoFocus
              />
            </div>
            <DialogActions>
              <button type="button" className={ui.secondary} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <SubmitButton type="submit" className={ui.danger} disabled={pending}>
                {pending ? "Saving…" : "Mark refunded"}
              </SubmitButton>
            </DialogActions>
          </form>
        </Dialog>
      ) : null}
    </>
  );
}
