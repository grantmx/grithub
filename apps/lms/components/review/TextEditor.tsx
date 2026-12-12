"use client";

import Link from "next/link";
import { useActionState, useDeferredValue, useState } from "react";
import { type TextEditState, saveTextAction } from "@/app/staff/content-review/actions";
import ui from "@/components/ui.module.css";
import { Markdown, validateMarkdown } from "@/lib/markdown";
import styles from "./review.module.css";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";
import clsx from "clsx";

/**
 * Lesson-text editor (design.md §14, 2026-12-03): Markdown on the left, a live
 * preview as learners see it on the right. Saving makes a new draft version.
 */
export function TextEditor({
  itemId,
  version,
  title: initialTitle,
  body: initialBody,
  back,
}: {
  itemId: string;
  version: number;
  title: string;
  body: string;
  back: string;
}) {
  const [state, action, pending] = useActionState<TextEditState, FormData>(saveTextAction, {});
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const preview = useDeferredValue(body);
  const issues = validateMarkdown(preview);
  const changed = title !== initialTitle || body !== initialBody;

  return (
    <form action={action} className={ui.stack}>
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="back" value={back} />
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      <div className={ui.field}>
        <label htmlFor="title" className={ui.label}>
          Title
        </label>
        <input id="title" name="title" className={ui.input} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} required />
      </div>
      <div className={styles.editor}>
        <div className={ui.field}>
          <label htmlFor="body" className={ui.label}>
            Lesson text (Markdown)
          </label>
          <textarea
            id="body"
            name="body"
            className={clsx(ui.input, styles.source)}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            spellCheck
            required
            aria-describedby="body-hint"
          />
          <p id="body-hint" className={ui.hint}>
            Headings with ##, lists with -, code in ``` fences, images as ![description](https://…). Raw HTML is shown as text.
          </p>
        </div>
        <section className={clsx(styles.preview, styles.stickyPreview)} aria-label="Preview">
          <p className={styles.previewLabel}>Preview: as the learner sees it</p>
          <h2 style={{ marginTop: 0 }}>{title}</h2>
          <Markdown source={preview} />
        </section>
      </div>
      {issues.length ? (
        <ul className={ui.bannerError} role="status">
          {issues.map((i) => (
            <li key={`${i.line}-${i.message}`}>
              Line {i.line}: {i.message}
            </li>
          ))}
        </ul>
      ) : null}
      <div className={ui.row}>
        <SubmitButton type="submit" className={ui.button} disabled={pending || !changed || issues.length > 0}>
          {pending ? "Saving…" : `Save as version ${version + 1}`}
        </SubmitButton>
        <Link href={back} className={ui.textButton}>
          Cancel
        </Link>
      </div>
      <p className={ui.hint}>The new version needs approval by an assessor and then a moderator before learners see it.</p>
    </form>
  );
}
