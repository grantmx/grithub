"use client";

import { useEffect, useState, type ReactNode } from "react";
import styles from "./IconTip.module.css";

/**
 * Shows `label` in the dark icon tooltip (design.md §14, 2026-12-08 and
 * 2026-12-09) above its child on hover or keyboard focus. The tooltip is
 * `position: fixed`, so a table's scroll box never cuts it off; it is
 * aria-hidden, so the child must carry its own accessible name (aria-label).
 */
export function IconTip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [tip, setTip] = useState<{ top: number; left: number } | null>(null);

  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setTip({ top: r.top, left: r.left + r.width / 2 });
  };
  const hide = () => setTip(null);

  // A fixed tooltip would drift from its icon on scroll: hide it instead.
  useEffect(() => {
    if (!tip) return;
    window.addEventListener("scroll", hide, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", hide, { capture: true });
  }, [tip]);

  return (
    <span
      className={styles.wrap}
      onPointerEnter={(e) => show(e.currentTarget)}
      onPointerLeave={hide}
      onFocus={(e) => show(e.currentTarget)}
      onBlur={hide}
      onKeyDown={(e) => {
        if (e.key === "Escape") hide();
      }}
    >
      {children}
      {tip ? (
        <span
          className={styles.tip}
          style={{ top: tip.top, left: tip.left }}
          aria-hidden="true"
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}
