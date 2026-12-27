import type { ReactNode } from "react";
import { savePreferencesAction } from "@/app/(learn)/actions";
import { signOut } from "@/app/account/actions";
import type { Preferences } from "@/lib/server/preferences";
import { HeaderMenu } from "./HeaderMenu";
import { Icon } from "./Icon";
import type { IconName } from "./icons.generated";
import { NavDrawer } from "./NavDrawer";
import { NavLink } from "./NavLink";
import { navExcludes } from "@/lib/navCurrent";
import { ORG } from "@/lib/tenant";
import { TextSizeControl } from "./TextSizeControl";
import styles from "./AppShell.module.css";
import { SubmitButton } from "@/components/SubmitButton";

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  /** A count of new items (e.g. unseen moderation feedback). */
  badge?: number;
  /** The path whose pages make this link current, when not `href`. */
  match?: string;
};
/** A sidebar group; `label` shows as a small heading (staff role groups). */
export type NavGroup = { label?: string; items: NavItem[] };
/** Extra links in the avatar menu (ways between learner, staff and admin). */
export type MenuLink = { href: string; label: string; icon: IconName };

/** The logo link's name, in every shell. */
export const LOGO_LINK_LABEL = `${ORG.shortName} website`;

/** Which part of the LMS the shell is showing (design.md §14, 2026-12-05). */
export type ShellArea = "learner" | "staff" | "admin";

/**
 * Wording per area, in one place (design.md §14, 2026-12-06: admin screens
 * read "Admin", not "Staff"): the top-bar label and the sidebar's name.
 */
export const AREA_LABELS: Record<ShellArea, { bar: string; nav: string }> = {
  learner: { bar: "Learn", nav: "Main" },
  staff: { bar: "Staff", nav: "Staff navigation" },
  admin: { bar: "Admin", nav: "Admin navigation" },
};

/** Main destinations (design.md §3, §14 2026-11-14). */
export const LEARNER_NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: "home" },
  { href: "/learn", label: "Learn", icon: "learn" },
  { href: "/library", label: "Library", icon: "library" },
  { href: "/messages", label: "Messages", icon: "messages" },
];

/** Help sits in the top bar, not the sidebar (design.md §14, 2026-12-27). */
export const HELP_LINK = { href: "/messages/help/new", match: "/messages/help" };

/** The learner sidebar: main destinations. */
export const LEARNER_GROUPS: NavGroup[] = [{ items: LEARNER_NAV }];

/** The top bar's Help button, shared with the signed-out shell (PublicShell). */
export function HelpLink() {
  return (
    <NavLink
      href={HELP_LINK.href}
      match={HELP_LINK.match}
      className={styles.iconButton}
      title="Help"
      aria-label="Help"
    >
      <Icon name="help" size={24} />
    </NavLink>
  );
}

/** The sidebar's links, shared with the signed-out shell (PublicShell). */
export function SideNav({
  label,
  groups,
  home = "/",
}: {
  label: string;
  groups: NavGroup[];
  /** The area's home link, current only on that exact page. */
  home?: string;
}) {
  // Help's path is listed so Messages gives way to the top bar's Help button.
  const paths = [
    ...groups.flatMap((g) => g.items.map((i) => i.match ?? i.href)),
    HELP_LINK.match,
  ];

  const link = (item: NavItem) => (
    <li key={item.href}>
      <NavLink
        href={item.href}
        className={styles.navLink}
        exact={(item.match ?? item.href) === "/" || item.href === home}
        match={item.match}
        excludes={navExcludes(item.match ?? item.href, paths)}
        tip={item.label}
      >
        <span className={styles.iconWrap}>
          <Icon name={item.icon} size={24} />
          {item.badge ? (
            <span className={styles.railDot} aria-hidden="true" />
          ) : null}
        </span>
        <span className={styles.label}>{item.label}</span>
        {item.badge ? (
          <span className={styles.badge}>
            {item.badge}
            <span className={styles.srOnly}> new</span>
          </span>
        ) : null}
      </NavLink>
    </li>
  );

  return (
    <nav aria-label={label} className={styles.sideNav}>
      {groups.map((g, i) => (
        <div key={g.label ?? i} className={styles.navGroup}>
          {g.label ? <p className={styles.groupLabel}>{g.label}</p> : null}
          <ul className={styles.navList}>{g.items.map((item) => link(item))}</ul>
        </div>
      ))}
    </nav>
  );
}

/**
 * The one shell for learner, staff and admin screens (design.md §14,
 * 2026-12-05: same top bar, sidebar, colours and shadows everywhere; staff
 * and admin keep their own sidebar links; the bar reads "Staff" or "Admin").
 *
 * Learner shell (design.md §3, §14 2026-11-14 and 2026-12-03): a full-width
 * header (phone ☰, logo, search slot for later, Help, notifications bell, Display
 * popover with text size, avatar popover with Profile, a Dark mode switch and
 * Sign out) above a left sidebar. The header is the same on every screen size.
 * Theme is white by default (2026-11-11): the stored "system" value means light.
 * Laptops (900px and up): "Collapse" at the foot of the sidebar shrinks it to
 * icons instantly (CSS only), remembered in a cookie.
 * Below 900px: ☰ opens the same sidebar as a drawer.
 * Sidebar: Home · Learn · Library · Messages. Plain forms and
 * <details>, so everything except the drawer animation works without
 * JavaScript.
 */
export function AppShell({
  prefs,
  navCollapsed = false,
  unread = 0,
  area = "learner",
  nav = LEARNER_GROUPS,
  menuLinks = [],
  children,
}: {
  prefs: Preferences;
  area?: ShellArea;
  nav?: NavGroup[];
  /**
   * Avatar-menu links under Profile (design.md §14, 2026-12-05): e.g. "Staff
   * area" and "Admin" for staff on learner screens, "Learner view" on staff
   * screens. Empty for learners.
   */
  menuLinks?: MenuLink[];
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

  const home =
    area === "learner" ? "/" : area === "admin" ? "/admin" : "/staff";
  const labels = AREA_LABELS[area];
  // Staff sidebars are long: on the icon rail they scroll, and names show as
  // a native tooltip instead of the learner rail's pop-out label.
  const longNav = nav.reduce((n, g) => n + g.items.length, 0) > 8;

  const bar = (
    <>
      {/* The logo leaves for the website (design.md §14, 2026-12-27). */}
      <a
        href={ORG.website}
        aria-label={LOGO_LINK_LABEL}
        className={styles.barLogo}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- static SVG logo */}
        <img className={styles.logo} src={logo} alt="" width={250} />{" "}
        <span>{labels.bar}</span>
      </a>
      {/* Search goes here later (design.md §14, 2026-11-14). */}
      <div className={styles.barCenter} />
      {area === "learner" ? <HelpLink /> : null}
      <NavLink href="/notifications" className={styles.iconButton}>
        <span className={styles.iconWrap}>
          <Icon name="notifications" size={24} />
          {dot}
        </span>
        <span className={styles.srOnly}>{unreadLabel}</span>
      </NavLink>
      <HeaderMenu label="Display" summary={<Icon name="textSize" size={24} />}>
        <TextSizeControl current={prefs.textSize} />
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
          {menuLinks.map((l) => (
            <li key={l.href}>
              <NavLink href={l.href} className={styles.menuItem}>
                <Icon name={l.icon} size={20} />
                {l.label}
              </NavLink>
            </li>
          ))}
          <li>
            {/* A plain form post, so the switch works without JavaScript. */}
            <form action={savePreferencesAction}>
              <SubmitButton
                type="submit"
                name="theme"
                value={dark ? "light" : "dark"}
                role="switch"
                aria-checked={dark}
                className={styles.menuItem}
              >
                Dark mode
                <span className={styles.switch} aria-hidden="true" />
              </SubmitButton>
            </form>
          </li>
          <li className={styles.menuDivider}>
            <form action={signOut}>
              <SubmitButton type="submit" className={styles.menuItem}>
                <Icon name="logout" size={20} />
                Sign out
              </SubmitButton>
            </form>
          </li>
        </ul>
      </HeaderMenu>
    </>
  );

  const sidebar = <SideNav label={labels.nav} groups={nav} home={home} />;

  // The shell <div> itself is rendered by NavDrawer (a client component), so
  // the rail can follow the route: course pages start collapsed.
  return (
    <NavDrawer
      bar={bar}
      sidebar={sidebar}
      initialCollapsed={navCollapsed}
      autoCollapse={area === "learner"}
      shellProps={{
        className: styles.shell,
        "data-shell": "",
        "data-theme": dark ? "dark" : "light",
        "data-text-size": prefs.textSize,
        "data-long-nav": longNav ? "" : undefined,
        "data-area": area,
      }}
    >
      {area === "learner" ? (
        children
      ) : (
        // Staff and admin pages sit on one white panel, like the learner
        // cards (design.md §14, 2026-12-05).
        <div className={styles.panel}>{children}</div>
      )}
    </NavDrawer>
  );
}
