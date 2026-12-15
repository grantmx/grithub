"use client";

import { useActionState, type ReactNode } from "react";
import {
  type PreviewCheckFormState,
  previewCheckAction,
} from "@/app/(learn)/preview/actions";
import styles from "./learn.module.css";

const IDLE: PreviewCheckFormState = { error: false };

/**
 * One of the preview check card's forms (2026-12-15): posts to
 * previewCheckAction, which updates the card in place, so the page never
 * reloads and Fundisa keeps talking. The card's content (stem, options,
 * button) comes in as children from the server-rendered PreviewCheckCard.
 */
export function PreviewCheckForm({
  sectionId,
  fields,
  className,
  children,
}: {
  sectionId: string;
  /** Hidden fields: q, t, n as the card needs them. */
  fields: Record<string, string | number>;
  className?: string;
  children: ReactNode;
}) {
  const [state, act] = useActionState(previewCheckAction, IDLE);
  return (
    <form action={act} className={className}>
      {state.error ? (
        <p role="alert" className={styles.alert}>
          That didn&apos;t work. Please try again.
        </p>
      ) : null}
      <input type="hidden" name="sectionId" value={sectionId} />
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
    </form>
  );
}
