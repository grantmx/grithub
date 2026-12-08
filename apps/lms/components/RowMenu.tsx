"use client";

import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import ui from "./ui.module.css";

/**
 * A table row's ⋯ actions menu: a plain <details>, so it opens without
 * JavaScript. With JavaScript:
 * - only one row menu is open at a time (opening one closes the others);
 * - the panel is placed with fixed positioning next to the button, so a
 *   scrolling table wrapper can't clip it, and it flips above the button when
 *   there's no room below;
 * - Escape, a click outside or following a link closes it.
 * Dialogs opened from the menu render at the body (a portal), so they stay
 * open when the menu closes.
 */
export function RowMenu({
  label,
  summary = "⋯",
  summaryId,
  children,
}: {
  /** Accessible name, e.g. "Actions for Thandi Mokoena". */
  label: string;
  summary?: ReactNode;
  summaryId?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  const place = useCallback(() => {
    const el = ref.current;
    const panel = panelRef.current;
    const button = el?.querySelector("summary");
    if (!el?.open || !panel || !button) return;
    const r = button.getBoundingClientRect();
    const gap = 4;
    const margin = 8;
    panel.style.position = "fixed";
    panel.style.right = `${Math.max(margin, window.innerWidth - r.right)}px`;
    panel.style.maxHeight = "";
    const h = panel.offsetHeight;
    const below = window.innerHeight - r.bottom - gap - margin;
    const above = r.top - gap - margin;
    if (h <= below || below >= above) {
      panel.style.top = `${r.bottom + gap}px`;
      panel.style.bottom = "auto";
      if (h > below) panel.style.maxHeight = `${below}px`;
    } else {
      panel.style.top = "auto";
      panel.style.bottom = `${window.innerHeight - r.top + gap}px`;
      if (h > above) panel.style.maxHeight = `${above}px`;
    }
  }, []);

  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onToggle = () => {
      if (!el.open) return;
      document
        .querySelectorAll<HTMLDetailsElement>("details[data-row-menu][open]")
        .forEach((other) => {
          if (other !== el) other.open = false;
        });
      place();
    };
    // A dialog opened from this menu (rendered at the body) isn't "outside";
    // a dialog the menu itself sits in is.
    const inOtherDialog = (node: Element | null) => {
      const d = node?.closest("dialog");
      return Boolean(d && !d.contains(el));
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (el.open && target && !el.contains(target) && !inOtherDialog(target))
        el.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !el.open) return;
      const openDialogs = Array.from(document.querySelectorAll("dialog[open]"));
      if (openDialogs.some((d) => !d.contains(el))) return;
      // Close only the menu, not a dialog it sits in.
      e.preventDefault();
      el.open = false;
      el.querySelector("summary")?.focus();
    };
    const onMove = () => place();
    el.addEventListener("toggle", onToggle);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      el.removeEventListener("toggle", onToggle);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [place]);

  return (
    <details ref={ref} className={ui.menu} data-row-menu="">
      <summary id={summaryId} aria-label={label}>
        {summary}
      </summary>
      <div ref={panelRef} className={ui.menuPanel}>
        {children}
      </div>
    </details>
  );
}
