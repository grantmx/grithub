"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";
import ui from "./ui.module.css";
import styles from "./Dialog.module.css";

/**
 * A modal dialog (native <dialog>), opened when it mounts. Escape, the
 * backdrop's close event or the caller's Cancel closes it; focus is trapped by
 * the browser and returns to the opener when it closes.
 */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby={titleId} onClose={onClose}>
      <h2 id={titleId} className={ui.h2}>
        {title}
      </h2>
      {children}
    </dialog>
  );
}

/** Right-aligned Cancel / primary buttons at the bottom of a dialog form. */
export function DialogActions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>;
}
