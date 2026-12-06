"use client";

import { useState } from "react";
import styles from "./learn.module.css";

/** Copy a link to the clipboard; without JavaScript the link itself is shown. */
export function CopyLink({ url, label, className }: { url: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "Link copied" : label}
      </button>
      <span role="status" className={styles.srOnly}>
        {copied ? "Verification link copied to the clipboard" : ""}
      </span>
    </>
  );
}
