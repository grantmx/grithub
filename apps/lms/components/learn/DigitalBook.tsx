import Link from "next/link";
import { Icon } from "../Icon";
import styles from "./learn.module.css";

/**
 * "Digital book" beside the Start/Continue button (design.md §14, 2027-01-01):
 * the course's library item, opened in a new tab.
 */
export function DigitalBook({ href }: { href: string }) {
  return (
    <Link className={styles.secondary} href={href} prefetch={false} target="_blank" rel="noopener">
      <Icon name="library" />
      Digital book
      <span className={styles.srOnly}> (opens in a new tab)</span>
    </Link>
  );
}
