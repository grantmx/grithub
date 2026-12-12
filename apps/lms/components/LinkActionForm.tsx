"use client";

import { useActionState } from "react";
import type { LinkFormState } from "@/app/auth/actions";
import ui from "./ui.module.css";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";
import clsx from "clsx";

/**
 * The one-button form on emailed sign-in and invitation links. Shows that
 * something is happening while the link is checked, and says so plainly if
 * it fails, instead of leaving the button looking dead. Works without
 * JavaScript too (the form posts and redirects as before).
 */
export function LinkActionForm({
  action,
  token,
  label,
  pendingLabel,
  className,
}: {
  action: (state: LinkFormState, form: FormData) => Promise<LinkFormState>;
  token: string;
  label: string;
  pendingLabel: string;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className={className}>
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      <input type="hidden" name="token" value={token} />
      <SubmitButton
        type="submit"
        className={clsx(ui.button, ui.full)}
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? pendingLabel : label}
      </SubmitButton>
    </form>
  );
}
