"use client";

import { useActionState } from "react";
import ui from "@/components/ui.module.css";
import { signUp } from "./actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";

export function SignupForm() {
  const [state, action, pending] = useActionState(signUp, {});
  return (
    <form action={action} className={ui.stack}>
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      <div className={ui.field}>
        <label htmlFor="name" className={ui.label}>
          Your name
        </label>
        <input
          placeholder=" "
          id="name"
          name="name"
          className={ui.input}
          defaultValue={state.name}
          maxLength={120}
          autoComplete="name"
          required
        />
      </div>
      <div className={ui.field}>
        <label htmlFor="email" className={ui.label}>
          Email
        </label>
        <input
          placeholder=" "
          id="email"
          name="email"
          type="email"
          className={ui.input}
          defaultValue={state.email}
          maxLength={254}
          autoComplete="email"
          required
        />
      </div>
      <SubmitButton type="submit" className={ui.button} disabled={pending}>
        {pending ? "Sending…" : "Create account"}
      </SubmitButton>
    </form>
  );
}
