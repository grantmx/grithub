"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import styles from "./AppShell.module.css";

/**
 * A header popover (design.md §14, 2026-12-03): a plain <details>, so it opens
 * and closes without JavaScript. With JavaScript it also closes on Escape, on
 * a click outside it and after following a link.
 */
export function HeaderMenu({
  summary,
  label,
  children,
}: {
  /** The icon shown in the header. */
  summary: ReactNode;
  /** Accessible name for the button. */
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      if (el.open && !el.contains(e.target as Node)) el.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && el.open) {
        el.open = false;
        el.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <details ref={ref} className={styles.menu}>
      <summary className={styles.iconButton} aria-label={label} title={label}>
        {summary}
      </summary>
      <div className={styles.menuPanel}>{children}</div>
    </details>
  );
}
