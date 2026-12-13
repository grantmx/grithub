"use client";

import { useActionState } from "react";
import { Alert } from "@/components/Alert";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import { type ReceiptState, retryReceiptAction } from "./actions";

/** Try again for a receipt Please Invoice Me hasn't issued yet (design.md §14, 2026-12-13, phase 4). */
export function RetryReceipt({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState<ReceiptState, FormData>(retryReceiptAction, {});
  return (
    <form action={action} className={ui.stack}>
      {state.error || state.success ? (
        <Alert role={state.error ? "alert" : "status"} tone={state.error ? "error" : "success"}>
          {state.error ?? state.success}
        </Alert>
      ) : null}
      <input type="hidden" name="orderId" value={orderId} />
      <div>
        <SubmitButton type="submit" className={ui.secondary} disabled={pending}>
          {pending ? "Trying…" : "Try again"}
        </SubmitButton>
      </div>
    </form>
  );
}
