"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { Icon } from "./Icon";
import ui from "./ui.module.css";
import styles from "./CopyCode.module.css";

/**
 * A code block that copies its text on click (design.md §14, 2026-12-12).
 * A copy icon shows in the top-right corner on hover or keyboard focus, and is
 * always shown (faded) on touch screens. After copying it turns into a green
 * tick with "Copied" for 2 seconds; screen readers hear "Copied to the
 * clipboard". Selecting text with the mouse does not copy, so part of the
 * block can still be selected by hand. Without JavaScript it is a plain block.
 */
export function CopyCode({
  text,
  children,
  className,
  label,
  buttonLabel = "Copy",
}: {
  /** The exact text copied to the clipboard. */
  text: string;
  /** What to show inside the <pre>; defaults to `text`. */
  children?: ReactNode;
  /** Class for the <pre> (its look stays with the caller). */
  className?: string;
  /** Accessible name of the scrollable block, e.g. "Python code". */
  label?: string;
  /** Accessible name of the copy button, e.g. "Copy prompt". */
  buttonLabel?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const onBlockClick = () => {
    // Leave a hand-made selection alone.
    if (window.getSelection()?.toString()) return;
    void copy();
  };

  return (
    <div className={styles.wrap} data-copied={copied || undefined}>
      <pre
        className={clsx(className, styles.pre)}
        tabIndex={0}
        aria-label={label}
        onClick={onBlockClick}
      >
        {children ?? text}
      </pre>
      <button
        type="button"
        className={styles.button}
        onClick={copy}
        aria-label={copied ? "Copied" : buttonLabel}
        title={copied ? "Copied" : buttonLabel}
      >
        <Icon name={copied ? "correct" : "copy"} size={18} />
        {copied && <span className={styles.copiedText}>Copied</span>}
      </button>
      <span role="status" className={ui.srOnly}>
        {copied ? "Copied to the clipboard" : ""}
      </span>
    </div>
  );
}
