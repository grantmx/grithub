"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { NAV_COLLAPSED_COOKIE } from "@/lib/navCookie";
import { Icon } from "./Icon";
import styles from "./AppShell.module.css";

const SIDEBAR_ID = "sidebar";

/**
 * Header + phone drawer for the learner sidebar (design.md §14, 2026-11-14;
 * collapse button at the sidebar's foot since 2026-12-03). Below
 * 900px the sidebar slides in from the left when ☰ is pressed. Without
 * JavaScript the ☰ and close controls are plain links to #sidebar / #main and
 * CSS (:target) opens and closes the drawer.
 */
export function NavDrawer({
  bar,
  sidebar,
  initialCollapsed,
  children,
}: {
  /** Laptop sidebar starts as icons only (from the cookie). */
  initialCollapsed: boolean;
  /** Header content after the phone ☰ button (logo, bell, Display, avatar menu). */
  bar: ReactNode;
  sidebar: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  // The page the drawer was opened on: following a link closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = useCallback(
    (next: boolean) => setOpenOn(next ? pathname : null),
    [pathname],
  );
  const toggleRef = useRef<HTMLAnchorElement>(null);
  const collapseRef = useRef<HTMLButtonElement>(null);
  const [collapsed, setCollapsed] = useState(initialCollapsed);

  // Laptops: collapse to icons instantly (CSS reads data-collapsed on the
  // shell); remembered for a year in a cookie so the next page renders the
  // same way on the server. No server round trip.
  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    const shell = collapseRef.current?.closest<HTMLElement>("[data-shell]");
    if (next) shell?.setAttribute("data-collapsed", "");
    else shell?.removeAttribute("data-collapsed");
    document.cookie = `${NAV_COLLAPSED_COOKIE}=${next ? "1" : "0"}; Path=/; Max-Age=31536000; SameSite=Lax`;
  };
  const panelRef = useRef<HTMLElement>(null);

  const close = useCallback(
    (returnFocus: boolean) => {
      setOpen(false);
      if (returnFocus) toggleRef.current?.focus();
    },
    [setOpen],
  );

  // Close when the window widens to the laptop sidebar.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 900px)");
    const onChange = () => {
      if (wide.matches) setOpen(false);
    };
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, [setOpen]);

  useEffect(() => {
    if (!open) return;
    panelRef.current
      ?.querySelector<HTMLElement>("a[href], button, summary")
      ?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  return (
    <>
      <header className={styles.header}>
        <a
          ref={toggleRef}
          href={`#${SIDEBAR_ID}`}
          role="button"
          className={`${styles.iconButton} ${styles.drawerToggle}`}
          aria-controls={SIDEBAR_ID}
          aria-expanded={open}
          onClick={(e) => {
            e.preventDefault();
            setOpen(!open);
          }}
        >
          <Icon name="menu" size={24} />
          <span className={styles.srOnly}>Menu</span>
        </a>
        {bar}
      </header>

      <aside
        id={SIDEBAR_ID}
        ref={panelRef}
        className={styles.sidebar}
        data-open={open || undefined}
      >
        <a
          href="#main"
          role="button"
          className={`${styles.iconButton} ${styles.drawerClose}`}
          onClick={(e) => {
            e.preventDefault();
            close(true);
          }}
        >
          <Icon name="close" size={24} />
          <span className={styles.srOnly}>Close menu</span>
        </a>
        {sidebar}
        {/* Laptops only: collapse to the icon rail (design.md §14, 2026-12-03). */}
        <div className={`${styles.sideFoot} ${styles.collapseFoot}`}>
          <button
            ref={collapseRef}
            type="button"
            className={styles.navLink}
            aria-controls={SIDEBAR_ID}
            aria-pressed={collapsed}
            onClick={toggleCollapsed}
          >
            <span className={styles.iconWrap}>
              <Icon name={collapsed ? "expand" : "collapse"} size={24} />
            </span>
            <span className={styles.label}>
              {collapsed ? "Expand" : "Collapse"}
            </span>
          </button>
        </div>
      </aside>

      {open ? (
        <div
          className={styles.backdrop}
          aria-hidden="true"
          onClick={() => close(true)}
        />
      ) : null}

      <main id="main" className={styles.main} inert={open || undefined}>
        {children}
      </main>
    </>
  );
}
