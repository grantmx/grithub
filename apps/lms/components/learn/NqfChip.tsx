import clsx from "clsx";
import styles from "./learn.module.css";

/**
 * "NQF level 4" as a chip, one colour per level (design.md §14, 2026-12-15).
 * Used on accredited course cards and the course page's enrol panel.
 */
export function NqfChip({ level }: { level: number }) {
  return (
    <span className={clsx(styles.kindChip, styles.nqfChip)} data-level={level}>
      NQF level {level}
    </span>
  );
}
