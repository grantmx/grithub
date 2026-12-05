import type { ReactNode } from "react";
import { savePreferencesAction } from "@/app/(learn)/actions";
import { signOut } from "@/app/account/actions";
import type { Preferences } from "@/lib/server/preferences";
import { HeaderMenu } from "./HeaderMenu";
import { Icon } from "./Icon";
import type { IconName } from "./icons.generated";
import { NavDrawer } from "./NavDrawer";
import { NavLink } from "./NavLink";
import styles from "./AppShell.module.css";

type NavItem = { href: string; label: string; icon: IconName };

/** Main destinations (design.md §3, §14 2026-11-14). */
export const LEARNER_NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: "home" },
  { href: "/learn", label: "Learn", icon: "learn" },
  { href: "/library", label: "Library", icon: "library" },
  { href: "/messages", label: "Messages", icon: "messages" },
];

/** Support links, shown under the main ones. Profile is in the header. */
export const LEARNER_ACCOUNT_NAV: NavItem[] = [
  { href: "/messages/help/new", label: "Help", icon: "help" },
];

const SIZES: { value: Preferences["textSize"]; label: string; name: string }[] =
  [
    { value: "s", label: "S", name: "Small" },
    { value: "m", label: "M", name: "Medium" },
    { value: "l", label: "L", name: "Large" },
    { value: "xl", label: "XL", name: "Extra large" },
  ];

/**
 * Learner shell (design.md §3, §14 2026-11-14 and 2026-12-03): a full-width
 * header (phone ☰, logo, search slot for later, notifications bell, Display
 * popover with text size, avatar popover with Profile, a Dark mode switch and
 * Sign out) above a left sidebar. The header is the same on every screen size.
 * Theme is white by default (2026-11-11): the stored "system" value means light.
 * Laptops (900px and up): "Collapse" at the foot of the sidebar shrinks it to
 * icons instantly (CSS only), remembered in a cookie.
 * Below 900px: ☰ opens the same sidebar as a drawer.
 * Sidebar: Home · Learn · Library · Messages, then Help. Plain forms and
 * <details>, so everything except the drawer animation works without
 * JavaScript.
 */
export function AppShell({
  prefs,
  navCollapsed = false,
  unread = 0,
  staffLinks = [],
  children,
}: {
  prefs: Preferences;
  /**
   * Staff-only links in the avatar menu (design.md §14, 2026-12-05): "Staff
   * area" and, for SDP admins, "Admin". Empty for learners.
   */
  staffLinks?: { href: string; label: string }[];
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
        <img className={styles.logo} src={logo} alt="" width={250} /> <span>Learn</span>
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
      <HeaderMenu label="Display" summary={<Icon name="textSize" size={24} />}>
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
      </HeaderMenu>
      <HeaderMenu
        label="Account menu"
        summary={<Icon name="profile" size={24} />}
      >
        <ul className={styles.menuList}>
          <li>
            <NavLink href="/profile" className={styles.menuItem}>
              <Icon name="profile" size={20} />
              Profile
            </NavLink>
          </li>
          {staffLinks.map((l) => (
            <li key={l.href}>
              <a href={l.href} className={styles.menuItem}>
                <Icon name="account" size={20} />
                {l.label}
              </a>
            </li>
          ))}
          <li>
            {/* A plain form post, so the switch works without JavaScript. */}
            <form action={savePreferencesAction}>
              <button
                type="submit"
                name="theme"
                value={dark ? "light" : "dark"}
                role="switch"
                aria-checked={dark}
                className={styles.menuItem}
              >
                Dark mode
                <span className={styles.switch} aria-hidden="true" />
              </button>
            </form>
          </li>
          <li className={styles.menuDivider}>
            <form action={signOut}>
              <button type="submit" className={styles.menuItem}>
                <Icon name="logout" size={20} />
                Sign out
              </button>
            </form>
          </li>
        </ul>
      </HeaderMenu>
    </>
  );

  const sidebar = (
    <nav aria-label="Main" className={styles.sideNav}>
      <ul className={styles.navList}>
        {LEARNER_NAV.map((item) => link(item))}
      </ul>
      <ul className={styles.navList}>
        {LEARNER_ACCOUNT_NAV.map((item) => link(item))}
      </ul>
    </nav>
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
