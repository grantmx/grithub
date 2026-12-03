import { type DiffPart, diffText, hasChanges } from "@/lib/textDiff";
import ui from "@/components/ui.module.css";
import styles from "./review.module.css";

/** Removed text struck through, added text underlined (never colour alone). */
export function DiffParts({ parts }: { parts: DiffPart[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.op === "same" ? (
          <span key={i}>{p.text}</span>
        ) : p.op === "del" ? (
          <del key={i}>
            <span className={ui.srOnly}> [removed: </span>
            {p.text}
            <span className={ui.srOnly}>] </span>
          </del>
        ) : (
          <ins key={i}>
            <span className={ui.srOnly}> [added: </span>
            {p.text}
            <span className={ui.srOnly}>] </span>
          </ins>
        ),
      )}
    </>
  );
}

export function DiffLegend() {
  return (
    <p className={styles.legend}>
      <span>
        <del className={styles.del}>Removed</del> struck through
      </span>
      <span>
        <ins className={styles.ins}>Added</ins> underlined
      </span>
    </p>
  );
}

/** One labelled field compared with the previous version. */
export function DiffField({ label, before, after }: { label: string; before: string; after: string }) {
  const parts = diffText(before, after);
  if (!hasChanges(parts)) return null;
  return (
    <div>
      <p className={styles.previewLabel}>{label}</p>
      <pre className={styles.diff}>
        <DiffParts parts={parts} />
      </pre>
    </div>
  );
}
