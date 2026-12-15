"use client";

import { useActionState, useEffect, useRef } from "react";
import {
  type SectionFormState,
  retryCheckAction,
  submitCheckAction,
} from "@/app/(learn)/actions";
import type { CheckOption } from "@/lib/server/sectionCheck";
import { SubmitButton } from "@/components/SubmitButton";
import styles from "./learn.module.css";

/**
 * The section page's forms that update in place (2026-12-15): Check answer
 * and Try again run with useActionState, so the page never reloads and
 * Fundisa keeps talking. Without JavaScript they post as plain forms. These
 * client parts see only option tokens and labels, never answer fields: the
 * graded result is rendered on the server (CheckCard).
 */

// TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
export const NOTICES: Record<
  NonNullable<SectionFormState["notice"]>,
  string
> = {
  choose: "Choose an answer first.",
  required: "Answer the check question before marking this section complete.",
  error: "That didn't work. Please try again.",
};

export const IDLE: SectionFormState = { notice: null, done: false };

export function Notice({ state }: { state: SectionFormState }) {
  return state.notice ? (
    <p role="alert" className={styles.alert}>
      {NOTICES[state.notice]}
    </p>
  ) : null;
}

export function AnswerForm({
  sectionId,
  attemptId,
  stem,
  options,
}: {
  sectionId: string;
  attemptId: string;
  stem: string;
  options: CheckOption[];
}) {
  const [state, submit] = useActionState(submitCheckAction, IDLE);
  return (
    <form action={submit} className={styles.stack}>
      <Notice state={state} />
      <input type="hidden" name="sectionId" value={sectionId} />
      <input type="hidden" name="attemptId" value={attemptId} />
      <fieldset className={styles.fieldset}>
        <legend className={styles.stem}>{stem}</legend>
        {options.map((o) => (
          <label key={o.token} className={styles.option}>
            <input type="radio" name="token" value={o.token} required />
            <span>{o.label}</span>
          </label>
        ))}
      </fieldset>
      <SubmitButton type="submit" className={styles.button}>
        Check answer
      </SubmitButton>
    </form>
  );
}

export function RetryForm({
  sectionId,
  triesLeft,
}: {
  sectionId: string;
  triesLeft: number;
}) {
  const [state, retry] = useActionState(retryCheckAction, IDLE);
  return (
    <form action={retry}>
      <Notice state={state} />
      <input type="hidden" name="sectionId" value={sectionId} />
      <SubmitButton type="submit" className={styles.secondary}>
        Try again ({triesLeft} left)
      </SubmitButton>
    </form>
  );
}

/**
 * The pressed button disappears when the card changes (result in place of
 * the question, or the next question): move focus to the card's heading so
 * keyboard and screen-reader users stay in the card. Not on first load.
 */
export function FocusOnChange({
  watch,
  targetId,
}: {
  watch: string;
  targetId: string;
}) {
  const last = useRef(watch);
  useEffect(() => {
    if (last.current !== watch) document.getElementById(targetId)?.focus();
    last.current = watch;
  }, [watch, targetId]);
  return null;
}
