"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { type CheckoutState, checkoutAction } from "@/app/(learn)/order-actions";
import { Alert } from "@/components/Alert";
import learn from "@/components/learn/learn.module.css";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import { PERSON_EMAIL_MAX, PERSON_NAME_MAX, RECEIPT_COMPANY_MAX, normaliseEmail } from "@/lib/checkout";
import { formatPrice } from "@/lib/courseOffer";
import styles from "./orders.module.css";

/**
 * The people on the Who page (design.md §14, 2026-12-13, phase 3): one name
 * and email per place, the first prefilled with the buyer unless they
 * already have everything. The total follows the rows: the buyer's own row
 * costs only what they don't have yet; everyone else pays the full price.
 */
export function CheckoutForm({
  kind,
  id,
  places,
  me,
  myCents,
  personCents,
  iHaveAll,
  cancelHref,
}: {
  kind: "course" | "bundle";
  id: string;
  places: number;
  me: { name: string; email: string };
  myCents: number;
  personCents: number;
  iHaveAll: boolean;
  cancelHref: string;
}) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(checkoutAction, {});
  const myEmail = normaliseEmail(me.email);
  const initial = (i: number) =>
    state.rows?.[i] ?? (i === 0 && !iHaveAll ? { name: me.name, email: me.email } : { name: "", email: "" });
  const [emails, setEmails] = useState<string[]>(() => Array.from({ length: places }, (_, i) => initial(i).email));
  const hasMe = emails.some((e) => normaliseEmail(e) === myEmail);
  const others = emails.filter((e) => normaliseEmail(e) !== myEmail).length;
  const total = (hasMe ? myCents : 0) + others * personCents;

  return (
    <form
      action={action}
      className={ui.stack}
      onInput={(e) => {
        const t = e.target as HTMLInputElement;
        const m = /^email_(\d+)$/.exec(t.name);
        if (m) setEmails((xs) => xs.map((x, i) => (i === Number(m[1]) ? t.value : x)));
      }}
    >
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <ol className={styles.people}>
        {Array.from({ length: places }, (_, i) => {
          const row = initial(i);
          const err = state.rowErrors?.[i];
          const errId = `row-${i}-error`;
          const isMe = normaliseEmail(emails[i] ?? "") === myEmail;
          return (
            <li key={`${i}-${state.rows ? "s" : "i"}`}>
              <fieldset className={styles.person}>
                <legend>{isMe ? "You" : `Person ${i + 1}`}</legend>
                <div className={ui.field}>
                  <label className={ui.label} htmlFor={`name_${i}`}>
                    Name
                  </label>
                  <input
                    id={`name_${i}`}
                    name={`name_${i}`}
                    className={ui.input}
                    placeholder=" "
                    defaultValue={row.name}
                    maxLength={PERSON_NAME_MAX}
                    autoComplete={i === 0 ? "name" : "off"}
                    aria-invalid={err ? true : undefined}
                    aria-describedby={err ? errId : undefined}
                    required
                  />
                </div>
                <div className={ui.field}>
                  <label className={ui.label} htmlFor={`email_${i}`}>
                    Email
                  </label>
                  <input
                    id={`email_${i}`}
                    name={`email_${i}`}
                    type="email"
                    className={ui.input}
                    placeholder=" "
                    defaultValue={row.email}
                    maxLength={PERSON_EMAIL_MAX}
                    autoComplete={i === 0 ? "email" : "off"}
                    aria-invalid={err ? true : undefined}
                    aria-describedby={err ? errId : undefined}
                    required
                  />
                </div>
                {err ? (
                  <p id={errId} className={styles.rowError}>
                    {err}
                  </p>
                ) : isMe ? (
                  <p className={styles.rowNote}>This is you. Change it to buy only for other people.</p>
                ) : null}
              </fieldset>
            </li>
          );
        })}
      </ol>
      <div className={ui.field}>
        <label className={ui.label} htmlFor="company">
          Company name for the receipt (optional)
        </label>
        <input
          key={state.rows ? "s" : "i"}
          id="company"
          name="company"
          className={ui.input}
          placeholder=" "
          defaultValue={state.company ?? ""}
          maxLength={RECEIPT_COMPANY_MAX}
          autoComplete="organization"
        />
      </div>
      <p className={ui.muted}>
        We&apos;ll email everyone else a link to claim their place. It works for 30 days, and they sign in or sign up with
        that email to claim it.
      </p>
      <p className={styles.total} aria-live="polite">
        <span>Total</span>
        <strong>{formatPrice(total)}</strong>
      </p>
      <div className={styles.actions}>
        <SubmitButton type="submit" className={learn.button} disabled={pending}>
          {pending ? "Taking you to Paystack…" : "Pay with Paystack"}
        </SubmitButton>
        <Link href={cancelHref} className={learn.textLink}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
