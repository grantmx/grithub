"use client";

import {
  type FocusEvent,
  type HTMLAttributes,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { NAV_COLLAPSED_COOKIE, isCourseView } from "@/lib/navCookie";
import { ConsentFooter } from "./analytics/ConsentFooter";
import { Icon } from "./Icon";
import styles from "./AppShell.module.css";
import clsx from "clsx";

const SIDEBAR_ID = "sidebar";

/** Remember the laptop rail for a year (read by the layout on the server). */
function saveCollapsed(collapsed: boolean) {
  document.cookie = `${NAV_COLLAPSED_COOKIE}=${collapsed ? "1" : "0"}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

/**
 * Header + phone drawer for the learner sidebar (design.md §14, 2026-11-14;
 * collapse button at the sidebar's foot since 2026-12-03). Below
 * 900px the sidebar slides in from the left when ☰ is pressed. Without
 * JavaScript the ☰ and close controls are plain links to #sidebar / #main and
 * CSS (:target) opens and closes the drawer.
 *
 * It also renders the shell <div>, so the rail can follow the route: course
 * pages open collapsed (design.md §14, 2026-12-08) without touching the saved
 * preference, and on the rail each link's name shows in a dark tooltip to the
 * right of the icon on hover or keyboard focus.
 */
type ShellProps = HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string | undefined>;

type Tip = { label: string; top: number; left: number };

export function NavDrawer({
  bar,
  sidebar,
  initialCollapsed,
  autoCollapse = false,
  shellProps,
  children,
}: {
  /** Laptop sidebar starts as icons only (from the cookie). */
  initialCollapsed: boolean;
  /** Collapse to the rail on course pages (learner shell). */
  autoCollapse?: boolean;
  /** Attributes for the shell <div> (class, theme, text size…). */
  shellProps: ShellProps;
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
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  // On course pages the rail is the default; Expand there lasts until the
  // learner leaves the course pages (it isn't saved).
  const courseView = autoCollapse && isCourseView(pathname);
  const [courseExpanded, setCourseExpanded] = useState(false);
  const [wasCourseView, setWasCourseView] = useState(courseView);
  if (wasCourseView !== courseView) {
    setWasCourseView(courseView);
    if (!courseView) setCourseExpanded(false);
  }
  const rail = courseView ? !courseExpanded : collapsed;

  // Laptops: collapse to icons instantly (CSS reads data-collapsed on the
  // shell). Outside course pages the choice is remembered for a year in a
  // cookie so the next page renders the same way on the server.
  const toggleCollapsed = () => {
    setTip(null);
    if (courseView) {
      setCourseExpanded(rail);
      return;
    }
    const next = !collapsed;
    setCollapsed(next);
    saveCollapsed(next);
  };

  // Rail tooltips: one fixed-position label, so the scrolling sidebar can't
  // clip it. Screen readers already get each link's text (it stays in the
  // accessibility tree), so the tooltip is aria-hidden.
  const [tip, setTip] = useState<Tip | null>(null);
  const showTip = (target: EventTarget) => {
    if (!rail || !window.matchMedia("(min-width: 900px)").matches) return;
    const el = (target as Element).closest<HTMLElement>("[data-tip]");
    if (!el) {
      setTip(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setTip({ label: el.dataset.tip ?? "", top: r.top + r.height / 2, left: r.right + 8 });
  };
  const hideTip = () => setTip(null);
  const tipHandlers = {
    onPointerOver: (e: PointerEvent) => showTip(e.target),
    onPointerLeave: hideTip,
    onFocus: (e: FocusEvent) => {
      if ((e.target as HTMLElement).matches(":focus-visible")) showTip(e.target);
    },
    onBlur: hideTip,
  };
  useEffect(() => {
    if (!tip) return;
    const hide = () => setTip(null);
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [tip]);
  if (tip && !rail) setTip(null);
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
    <div {...shellProps} data-collapsed={rail || undefined}>
      <header className={styles.header}>
        <a
          ref={toggleRef}
          href={`#${SIDEBAR_ID}`}
          role="button"
          className={clsx(styles.iconButton, styles.drawerToggle)}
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
        {...tipHandlers}
      >
        <a
          href="#main"
          role="button"
          className={clsx(styles.iconButton, styles.drawerClose)}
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
        <div className={clsx(styles.sideFoot, styles.collapseFoot)}>
          <button
            type="button"
            className={styles.navLink}
            aria-controls={SIDEBAR_ID}
            aria-pressed={rail}
            onClick={toggleCollapsed}
            data-tip={rail ? "Expand" : "Collapse"}
          >
            <span className={styles.iconWrap}>
              <Icon name={rail ? "expand" : "collapse"} size={24} />
            </span>
            <span className={styles.label}>
              {rail ? "Expand" : "Collapse"}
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

      {tip ? (
        <div
          className={styles.railTip}
          style={{ top: tip.top, left: tip.left }}
          aria-hidden="true"
        >
          {tip.label}
        </div>
      ) : null}

      <main id="main" className={styles.main} inert={open || undefined}>
        {children}
        <ConsentFooter />
      </main>
    </div>
  );
}
