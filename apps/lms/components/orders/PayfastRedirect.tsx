"use client";

import { useEffect, useRef } from "react";
import { SubmitButton } from "../SubmitButton";
import ui from "../ui.module.css";

/**
 * Posts the signed checkout form to PayFast as soon as the page loads
 * (design.md §14, 2026-12-13: straight to PayFast). Without JavaScript, or
 * if the browser holds it back, the buyer presses Continue to PayFast.
 */
export function PayfastRedirect({ action, fields }: { action: string; fields: [string, string][] }) {
  const ref = useRef<HTMLFormElement>(null);
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    ref.current?.submit();
  }, []);
  return (
    <form ref={ref} action={action} method="post">
      {fields.map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <SubmitButton type="submit" className={ui.button}>
        Continue to PayFast
      </SubmitButton>
    </form>
  );
}
