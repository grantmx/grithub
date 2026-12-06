"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";
import { Icon } from "./Icon";
import ui from "./ui.module.css";
import styles from "./Dialog.module.css";

/**
 * A modal dialog (native <dialog>), opened when it mounts. The × button at
 * the top right, Escape or the caller's Cancel closes it; focus is trapped by
 * the browser and returns to the opener when it closes.
 */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // No close() on cleanup: it queues a "close" event that calls onClose, so
    // React's dev mount → unmount → mount cycle would shut the dialog straight
    // after opening it. Unmounting removes the <dialog> from the top layer.
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        // Escape: close through the caller so React state stays in step (and
        // Chrome can't swallow a repeat Escape).
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClose={(e) => {
        // Only this dialog's own close, never one from a dialog inside it.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.header}>
        <h2 id={titleId} className={ui.h2}>
          {title}
        </h2>
        <button
          type="button"
          className={styles.close}
          aria-label="Close"
          title="Close"
          onClick={onClose}
        >
          <Icon name="close" size={22} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

/** Right-aligned Cancel / primary buttons at the bottom of a dialog form. */
export function DialogActions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>;
}
