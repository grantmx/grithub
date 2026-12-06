"use client";

import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
} from "react";
import { useFormStatus } from "react-dom";
import ui from "./ui.module.css";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Force the busy state (for work that isn't a form action). */
  pending?: boolean;
};

/**
 * A form button that disables itself while its form's action runs, and
 * shows a small spinner before its label on the button that was pressed
 * (design.md §14, 2026-12-06). Every button in the form disables, so the
 * action can't be sent twice. Works in server components: drop it in
 * wherever a `<button type="submit">` would go.
 */
export function SubmitButton({
  pending: forced,
  disabled,
  children,
  type = "submit",
  ...rest
}: Props) {
  const status = useFormStatus();
  const ref = useRef<HTMLButtonElement>(null);
  const [pressed, setPressed] = useState(false);

  // Remember whether this button sent the form, so only it shows the spinner
  // when a form has more than one button (e.g. Approve / Send back).
  useEffect(() => {
    const button = ref.current;
    const form = button?.form;
    if (!button || !form) return;
    const onSubmit = (e: SubmitEvent) => setPressed(e.submitter === button);
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, []);

  const busy = forced ?? (status.pending && pressed);
  const locked = forced ?? status.pending;

  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      disabled={disabled || locked}
      aria-busy={busy || undefined}
    >
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}

/** The circular loading mark; takes the button's text colour. */
export function Spinner() {
  return (
    <svg
      className={ui.spinner}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="3"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
