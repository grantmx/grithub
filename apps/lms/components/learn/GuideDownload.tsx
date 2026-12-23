import Link from "next/link";
import { Icon } from "../Icon";
import styles from "./learn.module.css";

/**
 * "Learner guide" download beside the Start/Continue button (design.md §14,
 * 2026-12-23). Opens /learn/guide/:id, which checks the learner is enrolled and
 * redirects to a short-lived signed link; the PDF stays in private storage.
 * In course preview (`href` set to /preview/guide/:id) staff see the button even
 * before a guide is uploaded, disabled with a note, so they can see what
 * learners will get.
 */
export function GuideDownload({
  qualificationId,
  href,
  unavailable = false,
}: {
  qualificationId: string;
  href?: string;
  unavailable?: boolean;
}) {
  if (unavailable) {
    return (
      <button
        type="button"
        className={styles.secondary}
        disabled
        title="No learner guide has been uploaded yet (Form 5 readiness, row 4.2.2)"
      >
        <Icon name="download" />
        Learner guide
        <span className={styles.srOnly}> (not uploaded yet)</span>
      </button>
    );
  }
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
