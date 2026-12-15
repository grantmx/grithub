"use client";

import { useActionState } from "react";
import { completeSectionAction } from "@/app/(learn)/actions";
import { Icon } from "../Icon";
import { SubmitButton } from "@/components/SubmitButton";
import { IDLE, Notice } from "./SectionForms";
import styles from "./learn.module.css";
import clsx from "clsx";

/**
 * Mark as completed, in place (2026-12-15): the button turns into "Section
 * complete" without reloading the page, so Fundisa keeps talking. Posts as a
 * plain form without JavaScript.
 */
export function CompleteControl({
  sectionId,
  completed,
  canComplete,
}: {
  sectionId: string;
  completed: boolean;
  /** False while the section's check is still unanswered. */
  canComplete: boolean;
}) {
  const [state, complete] = useActionState(completeSectionAction, IDLE);

  if (completed)
    return (
      <p
        className={clsx(styles.status, styles.statusDone)}
        role={state.done ? "status" : undefined}
      >
        <Icon name="done" /> Section complete
      </p>
    );

  return (
    <form action={complete}>
      <input type="hidden" name="sectionId" value={sectionId} />
      <SubmitButton
        type="submit"
        className={styles.secondary}
        disabled={!canComplete}
        aria-describedby={!canComplete ? "complete-hint" : undefined}
      >
        <Icon name="done" /> Mark as completed
      </SubmitButton>
      <Notice state={state} />
      {!state.notice && !canComplete ? (
        <p id="complete-hint" className={styles.hint}>
          Answer the check question first.
        </p>
      ) : null}
    </form>
  );
}
