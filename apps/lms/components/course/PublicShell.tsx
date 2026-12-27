import Image from "next/image";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AREA_LABELS, HelpLink, LEARNER_GROUPS, LOGO_LINK_LABEL, SideNav, type NavGroup } from "../AppShell";
import { NavDrawer } from "../NavDrawer";
import { SignInLink } from "./SignInLink";
import { NAV_COLLAPSED_COOKIE } from "@/lib/navCookie";
import { ORG } from "@/lib/tenant";
import shell from "../AppShell.module.css";
import styles from "./course.module.css";

/**
 * Signed out, Learn opens the course list so visitors can explore (/learn is
 * someone's own courses). The Library is public, but its sidebar link asks a
 * visitor to sign in like the rest: the proxy does that for the other links.
 */
const SIGNED_OUT_HREFS: Record<string, string> = {
  "/learn": "/learn/courses",
  "/library": `/signin?next=${encodeURIComponent("/library")}`,
};
const SIGNED_OUT_GROUPS: NavGroup[] = LEARNER_GROUPS.map((g) => ({
  ...g,
  items: g.items.map((i) => {
    const href = SIGNED_OUT_HREFS[i.href];
    return href ? { ...i, href, match: i.href } : i;
  }),
}));

/**
 * The frame for visitors without the app shell (design.md §14, 2026-12-27):
 * the learner sidebar, and a header with only the logo, Help and "Sign in". No bell,
 * Display menu or avatar. Light theme, default text size.
 */
export async function PublicShell({
  signInHref,
  signedIn = false,
  children,
}: {
  /** Where "Sign in" goes; by default it returns to the current page. */
  signInHref?: string;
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
          <a href={ORG.website} aria-label={LOGO_LINK_LABEL} className={shell.barLogo}>
            <Image height={70} loading="eager" className={shell.logo} src="/brand/grithub-logo-horz.svg" alt="" width={250} />
          </a>
          <div className={shell.barCenter} />
          <HelpLink />
          <SignInLink href={signInHref} className={styles.signIn} />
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
