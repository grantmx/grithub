"use client";

import { useState } from "react";
import { zipSync } from "fflate";
import ui from "@/components/ui.module.css";
import {
  CHECK_PROMPT,
  EXAMPLE_FOLDER,
  EXAMPLE_PACKAGE,
  EXAMPLE_TREE,
  PACKAGE_SPEC,
} from "@/lib/contentImport/examplePackage";
import styles from "./import.module.css";

/** A text block with a Copy button; without JavaScript the text can still be selected. */
function CopyBlock({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className={styles.copyBlock}>
      <div className={ui.row}>
        <button type="button" className={ui.secondary} onClick={copy}>
          {copied ? "Copied" : label}
        </button>
        <span role="status" className={ui.srOnly}>
          {copied ? "Copied to the clipboard" : ""}
        </span>
      </div>
      <pre className={styles.code} tabIndex={0}>
        {text}
      </pre>
    </div>
  );
}

/** Zip the example package (plus the spec) in the browser and download it. */
function downloadExample() {
  const enc = new TextEncoder();
  const files: Record<string, Uint8Array> = {
    [`${EXAMPLE_FOLDER}/PACKAGE-SPEC.md`]: enc.encode(PACKAGE_SPEC),
  };
  for (const [path, text] of Object.entries(EXAMPLE_PACKAGE)) {
    files[`${EXAMPLE_FOLDER}/${path}`] = enc.encode(text);
  }
  const url = URL.createObjectURL(
    new Blob([zipSync(files, { level: 6 })], { type: "application/zip" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${EXAMPLE_FOLDER}.zip`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Help under the upload box (design.md §14, 2026-12-05): a prompt to check a
 * package with Claude before importing, and the package format (folder tree,
 * a spec an LLM can follow, and a downloadable example package).
 */
export function PackageHelp() {
  return (
    <div className={ui.stack}>
      <details className={styles.help}>
        <summary>Prompt: check a package before importing</summary>
        <p className={ui.hint}>
          Paste this into Claude together with the package folder or .zip. It
          lists every file, field and rule the importer checks.
        </p>
        <CopyBlock label="Copy prompt" text={CHECK_PROMPT} />
      </details>

      <details className={styles.help}>
        <summary>Example package structure</summary>
        <p className={ui.hint}>
          A made-up two-section course that passes the check. Give the .zip and
          the spec to Claude as a template when you generate a new course.
        </p>
        <div>
          <button type="button" className={ui.button} onClick={downloadExample}>
            Download example package (.zip)
          </button>
        </div>
        <h3 className={ui.h2}>Folder tree</h3>
        <pre className={`${styles.code} ${styles.tree}`} tabIndex={0}>
          {EXAMPLE_TREE}
        </pre>
        <h3 className={ui.h2}>Package spec (for Claude)</h3>
        <p className={ui.hint}>
          Also included in the .zip as PACKAGE-SPEC.md.
        </p>
        <CopyBlock label="Copy spec" text={PACKAGE_SPEC} />
      </details>
    </div>
  );
}
