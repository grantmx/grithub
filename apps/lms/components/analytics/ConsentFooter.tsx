"use client";

import { usePathname } from "next/navigation";
import { isMeasuredPath } from "@/lib/analyticsPaths";
import { ORG } from "@/lib/tenant";
import { OPEN_SETTINGS_EVENT } from "./Analytics";
import styles from "./analytics.module.css";

/**
 * "Cookie settings · Privacy" at the foot of a measured page (design.md §14,
 * 2027-01-01). Rendered inside the shell or auth page, not in the root layout,
 * so it takes that page's light or dark theme.
 */
export function ConsentFooter() {
  const pathname = usePathname();
  // Unset (local, preview): no analytics, so there is nothing to choose.
  if (!process.env.NEXT_PUBLIC_GA_ID || !isMeasuredPath(pathname)) return null;
  return (
    <footer className={styles.footer}>
      <button type="button" className={styles.link} onClick={() => window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT))}>
        Cookie settings
      </button>
      <a className={styles.link} href={`${ORG.website}/privacy#cookies-and-website-usage`}>
        Privacy
      </a>
    </footer>
  );
}
