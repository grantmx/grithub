import Link from "next/link";
import type { ReactNode } from "react";
import shell from "../AppShell.module.css";
import styles from "./course.module.css";
import clsx from "clsx";

/**
 * Slim public header for signed-out visitors (design.md §14, 2026-12-06):
 * the app's white bar with only the logo and "Sign in". No sidebar, bell,
 * Display menu or avatar. Light theme, default text size.
 */
export function PublicShell({ signInHref, children }: { signInHref: string; children: ReactNode }) {
  return (
    <div className={shell.shell} data-shell="" data-theme="light" data-text-size="m">
      <header className={shell.header}>
        <Link href="/" aria-label="GRIT Hub Learning home" className={shell.barLogo}>
          {/* eslint-disable-next-line @next/next/no-img-element -- static SVG logo */}
          <img className={shell.logo} src="/brand/grithub-logo-horz.svg" alt="" width={250} />
        </Link>
        <div className={shell.barCenter} />
        <Link href={signInHref} className={styles.signIn}>
          Sign in
        </Link>
      </header>
      <main id="main" className={clsx(shell.main, styles.publicMain)}>
        {children}
      </main>
    </div>
  );
}
