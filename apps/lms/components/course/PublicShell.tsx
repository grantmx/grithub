import Link from "next/link";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AREA_LABELS, LEARNER_GROUPS, SideNav, type NavGroup } from "../AppShell";
import { NavDrawer } from "../NavDrawer";
import { NAV_COLLAPSED_COOKIE } from "@/lib/navCookie";
import shell from "../AppShell.module.css";
import styles from "./course.module.css";

/**
 * The Library is public, but its sidebar link asks a signed-out visitor to
 * sign in like the others. The other links need no change: the proxy sends
 * them to sign-in and back.
 */
const SIGNED_OUT_GROUPS: NavGroup[] = LEARNER_GROUPS.map((g) => ({
  ...g,
  items: g.items.map((i) =>
    i.href === "/library"
      ? { ...i, href: `/signin?next=${encodeURIComponent(i.href)}`, match: i.href }
      : i,
  ),
}));

/**
 * The frame for visitors without the app shell (design.md §14, 2026-12-27):
 * the learner sidebar, and a header with only the logo and "Sign in". No bell,
 * Display menu or avatar. Light theme, default text size.
 */
export async function PublicShell({
  signInHref,
  signedIn = false,
  children,
}: {
  signInHref: string;
  /** Signed in but setup not finished: links go straight to their pages. */
  signedIn?: boolean;
  children: ReactNode;
}) {
  const jar = await cookies();
  return (
    <NavDrawer
      initialCollapsed={jar.get(NAV_COLLAPSED_COOKIE)?.value === "1"}
      shellProps={{
        className: shell.shell,
        "data-shell": "",
        "data-theme": "light",
        "data-text-size": "m",
      }}
      bar={
        <>
          <Link href="/" aria-label={AREA_LABELS.learner.home} className={shell.barLogo}>
            {/* eslint-disable-next-line @next/next/no-img-element -- static SVG logo */}
            <img className={shell.logo} src="/brand/grithub-logo-horz.svg" alt="" width={250} />
          </Link>
          <div className={shell.barCenter} />
          <Link href={signInHref} className={styles.signIn}>
            Sign in
          </Link>
        </>
      }
      sidebar={
        <SideNav label={AREA_LABELS.learner.nav} groups={signedIn ? LEARNER_GROUPS : SIGNED_OUT_GROUPS} />
      }
    >
      <div className={styles.publicMain}>{children}</div>
    </NavDrawer>
  );
}
