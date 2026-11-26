import type { ReactNode } from "react";
import { savePreferencesAction } from "@/app/(learn)/actions";
import { signOut } from "@/app/account/actions";
import type { Preferences } from "@/lib/server/preferences";
import { Icon } from "./Icon";
import type { IconName } from "./icons.generated";
import { NavDrawer } from "./NavDrawer";
import { NavLink } from "./NavLink";
import styles from "./AppShell.module.css";

type NavItem = { href: string; label: string; icon: IconName };

/** Main destinations (design.md §3, §14 2026-11-14). */
export const LEARNER_NAV: NavItem[] = [
  { href: "/", label: "Dashboard Home", icon: "home" },
  { href: "/learn", label: "Learn", icon: "learn" },
  { href: "/library", label: "Library", icon: "library" },
  { href: "/messages", label: "Messages", icon: "messages" },
];

/** Support links, shown under the main ones. Profile is in the header. */
export const LEARNER_ACCOUNT_NAV: NavItem[] = [
  { href: "/signin/help", label: "Help", icon: "help" },
];

const SIZES: { value: Preferences["textSize"]; label: string; name: string }[] =
  [
    { value: "s", label: "S", name: "Small" },
    { value: "m", label: "M", name: "Medium" },
    { value: "l", label: "L", name: "Large" },
    { value: "xl", label: "XL", name: "Extra large" },
  ];

// White by default (design.md §14, 2026-11-11): the stored "system" value
// means light, and the phone/laptop setting is not followed.
const THEMES: { value: Preferences["theme"]; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/**
 * Learner shell (design.md §3, §14 2026-11-14): a full-width header (menu
 * button, logo, search slot for later, notifications bell) above a left
 * sidebar. Laptops (900px and up): the icon button left of the logo collapses
 * the sidebar to icons instantly (CSS only), remembered in a cookie.
 * Below 900px: ☰ opens the same sidebar as a drawer.
 * Sidebar: Home · Learn · Library · Messages, then Help, Display
 * (text size and theme) and Sign out. Plain forms, so everything except the
 * drawer animation works without JavaScript.
 */
export function AppShell({
  prefs,
  navCollapsed = false,
  unread = 0,
  children,
}: {
  prefs: Preferences;
  /** Laptop sidebar shown as icons only (from the NAV_COLLAPSED_COOKIE cookie). */
  navCollapsed?: boolean;
  /** Unread in-app notifications (the bell's dot). */
  unread?: number;
  children: ReactNode;
}) {
  const dark = prefs.theme === "dark";
  const logo = dark
    ? "/brand/grithub-logo-horz-white.svg"
    : "/brand/grithub-logo-horz.svg";
  const unreadLabel = `Notifications${unread > 0 ? `, ${unread} unread` : ""}`;
  const dot =
    unread > 0 ? <span className={styles.dot} aria-hidden="true" /> : null;

  const link = (item: NavItem) => (
    <li key={item.href}>
      <NavLink
        href={item.href}
        className={styles.navLink}
        exact={item.href === "/"}
      >
        <span className={styles.iconWrap}>
          <Icon name={item.icon} size={24} />
        </span>
        <span className={styles.label}>{item.label}</span>
      </NavLink>
    </li>
  );

  const bar = (
    <>
      <a href="/" aria-label="GRIT Hub Learning home" className={styles.barLogo}>
        {/* eslint-disable-next-line @next/next/no-img-element -- static SVG logo */}
        <img className={styles.logo} src={logo} alt="" width={250} /> <span>LMS</span>
      </a>
      {/* Search goes here later (design.md §14, 2026-11-14). */}
      <div className={styles.barCenter} />
      <a href="/notifications" className={styles.iconButton}>
        <span className={styles.iconWrap}>
          <Icon name="notifications" size={24} />
          {dot}
        </span>
        <span className={styles.srOnly}>{unreadLabel}</span>
      </a>
      <NavLink href="/profile" className={styles.iconButton}>
        <Icon name="profile" size={24} />
        <span className={styles.srOnly}>Profile</span>
      </NavLink>
    </>
  );

  const sidebar = (
    <>
      <nav aria-label="Main" className={styles.sideNav}>
        <ul className={styles.navList}>
          {LEARNER_NAV.map((item) => link(item))}
        </ul>
        <ul className={styles.navList}>
          {LEARNER_ACCOUNT_NAV.map((item) => link(item))}
        </ul>
      </nav>

      <div className={styles.sideFoot}>
        <details className={styles.display}>
          <summary className={styles.navLink}>
            <span className={styles.iconWrap}>
              <Icon name="textSize" size={24} />
            </span>
            <span className={styles.label}>Display</span>
          </summary>
          <div className={styles.displayPanel}>
            <form action={savePreferencesAction}>
              <fieldset className={styles.fieldset}>
                <legend className={styles.legend}>Text size</legend>
                <div className={styles.segmented}>
                  {SIZES.map((s) => (
                    <button
                      key={s.value}
                      type="submit"
                      name="textSize"
                      value={s.value}
                      className={styles.segment}
                      aria-pressed={prefs.textSize === s.value}
                      aria-label={`${s.name} text`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </fieldset>
            </form>
            <form action={savePreferencesAction}>
              <fieldset className={styles.fieldset}>
                <legend className={styles.legend}>Theme</legend>
                <div className={styles.segmented}>
                  {THEMES.map((t) => (
                    <button
                      key={t.value}
                      type="submit"
                      name="theme"
                      value={t.value}
                      className={styles.segment}
                      aria-pressed={(dark ? "dark" : "light") === t.value}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </fieldset>
            </form>
          </div>
        </details>

        <form action={signOut}>
          <button type="submit" className={styles.navLink}>
            <span className={styles.iconWrap}>
              <Icon name="logout" size={24} />
            </span>
            <span className={styles.label}>Sign out</span>
          </button>
        </form>
      </div>
    </>
  );

  return (
    <div
      className={styles.shell}
      data-shell=""
      data-theme={dark ? "dark" : "light"}
      data-text-size={prefs.textSize}
      data-collapsed={navCollapsed || undefined}
    >
      <NavDrawer bar={bar} sidebar={sidebar} initialCollapsed={navCollapsed}>
        {children}
      </NavDrawer>
    </div>
  );
}
