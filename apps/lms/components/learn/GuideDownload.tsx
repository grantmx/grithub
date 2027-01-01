import Link from "next/link";
import { Icon } from "../Icon";
import styles from "./learn.module.css";

/**
 * "Learner guide" download beside the Start/Continue button (design.md §14,
 * 2026-12-23). Opens /learn/guide/:id, which checks the learner is enrolled and
 * redirects to a short-lived signed link; the PDF stays in private storage.
 * Course preview passes `href` (/preview/guide/:id). Shown only when a guide
 * exists (2027-01-01).
 */
export function GuideDownload({ qualificationId, href }: { qualificationId: string; href?: string }) {
  return (
    <Link
      className={styles.secondary}
      href={href ?? `/learn/guide/${qualificationId}`}
      prefetch={false}
      download
    >
      <Icon name="download" />
      Learner guide
      <span className={styles.srOnly}> (PDF download)</span>
    </Link>
  );
}
