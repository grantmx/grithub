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
import {
  SHORT_CHECK_PROMPT,
  SHORT_EXAMPLE_FOLDER,
  SHORT_EXAMPLE_PACKAGE,
  SHORT_EXAMPLE_TREE,
  SHORT_PACKAGE_SPEC,
  SHORT_WRITE_PROMPT,
} from "@/lib/contentImport/exampleShortCourse";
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

/** Zip an example package (plus its spec) in the browser and download it. */
function downloadExample(folder: string, pkg: Record<string, string>, spec: string) {
  const enc = new TextEncoder();
  const files: Record<string, Uint8Array> = {
    [`${folder}/PACKAGE-SPEC.md`]: enc.encode(spec),
  };
  for (const [path, text] of Object.entries(pkg)) {
    files[`${folder}/${path}`] = enc.encode(text);
  }
  const url = URL.createObjectURL(
    new Blob([zipSync(files, { level: 6 })], { type: "application/zip" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${folder}.zip`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Help under the upload box (design.md §14, 2026-12-05; short courses
 * 2026-12-06): one group per package type, stacked. Each has a prompt to
 * check a package with Claude and the package format (folder tree, a spec an
 * LLM can follow, and a downloadable example). Short courses also have a
 * prompt to write a course from source material.
 */
export function PackageHelp() {
  return (
    <div className={ui.stack}>
      <section className={styles.helpGroup} aria-labelledby="help-short">
        <h2 id="help-short" className={ui.h2}>
          Short course packages
        </h2>
        <details className={styles.help}>
          <summary>Prompt: write a short course with Claude</summary>
          <p className={ui.hint}>
            Paste this into Claude (or another AI assistant) with your topic,
            audience and source material. It proposes an outline first, then
            writes every file of the package.
          </p>
          <CopyBlock label="Copy prompt" text={SHORT_WRITE_PROMPT} />
        </details>
        <details className={styles.help}>
          <summary>Prompt: check a short course package</summary>
          <p className={ui.hint}>
            Paste this into Claude together with the package folder or .zip. It
            lists every file, field and rule the importer checks.
          </p>
          <CopyBlock label="Copy prompt" text={SHORT_CHECK_PROMPT} />
        </details>
        <details className={styles.help}>
          <summary>Example short course</summary>
          <p className={ui.hint}>
            A made-up two-module course that passes the check. Give the .zip
            and the spec to Claude as a template when you write a new course.
          </p>
          <div>
            <button
              type="button"
              className={ui.button}
              onClick={() => downloadExample(SHORT_EXAMPLE_FOLDER, SHORT_EXAMPLE_PACKAGE, SHORT_PACKAGE_SPEC)}
            >
              Download example short course (.zip)
            </button>
          </div>
          <h3 className={ui.h2}>Folder tree</h3>
          <pre className={`${styles.code} ${styles.tree}`} tabIndex={0}>
            {SHORT_EXAMPLE_TREE}
          </pre>
          <h3 className={ui.h2}>Package spec (for Claude)</h3>
          <p className={ui.hint}>Also included in the .zip as PACKAGE-SPEC.md.</p>
          <CopyBlock label="Copy spec" text={SHORT_PACKAGE_SPEC} />
        </details>
      </section>

      <section className={styles.helpGroup} aria-labelledby="help-qcto">
        <h2 id="help-qcto" className={ui.h2}>
          QCTO programme packages
        </h2>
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
            A made-up two-section course that passes the check. Give the .zip
            and the spec to Claude as a template when you generate a new course.
          </p>
          <div>
            <button
              type="button"
              className={ui.button}
              onClick={() => downloadExample(EXAMPLE_FOLDER, EXAMPLE_PACKAGE, PACKAGE_SPEC)}
            >
              Download example package (.zip)
            </button>
          </div>
          <h3 className={ui.h2}>Folder tree</h3>
          <pre className={`${styles.code} ${styles.tree}`} tabIndex={0}>
            {EXAMPLE_TREE}
          </pre>
          <h3 className={ui.h2}>Package spec (for Claude)</h3>
          <p className={ui.hint}>Also included in the .zip as PACKAGE-SPEC.md.</p>
          <CopyBlock label="Copy spec" text={PACKAGE_SPEC} />
        </details>
      </section>
    </div>
  );
}
