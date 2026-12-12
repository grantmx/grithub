"use client";

import Link from "next/link";
import { useActionState, useDeferredValue, useState } from "react";
import { type BriefWordingState, saveBriefWordingAction } from "@/app/staff/content-review/actions";
import { Alert } from "@/components/Alert";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import { Markdown, validateMarkdown } from "@/lib/markdown";
import styles from "./review.module.css";
import clsx from "clsx";

type Criterion = { id: string; code: string; label: string; guidance: string };
type Variant = { id: string; label: string; instructions: string };

/**
 * Brief wording editor (design.md §14, 2026-12-09), laid out like the
 * lesson-text editor: Markdown on the left, the learner's view on the right.
 * Briefs keep one version, so saving changes the brief in place; criterion
 * codes and variant labels stay as they are.
 */
export function BriefEditor({
  briefId,
  title: initialTitle,
  instructions: initialInstructions,
  markingGuide: initialGuide,
  criteria: initialCriteria,
  variants: initialVariants,
  back,
}: {
  briefId: string;
  title: string;
  instructions: string;
  markingGuide: string;
  criteria: Criterion[];
  variants: Variant[];
  back: string;
}) {
  const [state, action, pending] = useActionState<BriefWordingState, FormData>(saveBriefWordingAction, {});
  const [title, setTitle] = useState(initialTitle);
  const [instructions, setInstructions] = useState(initialInstructions);
  const [guide, setGuide] = useState(initialGuide);
  const [criteria, setCriteria] = useState(initialCriteria);
  const [variants, setVariants] = useState(initialVariants);
  const preview = useDeferredValue(instructions);
  const previewVariants = useDeferredValue(variants);
  const issues = [
    ...validateMarkdown(preview).map((i) => ({ ...i, where: "Instructions" })),
    ...validateMarkdown(guide).map((i) => ({ ...i, where: "Marking guide" })),
  ];
  const changed =
    title !== initialTitle ||
    instructions !== initialInstructions ||
    guide !== initialGuide ||
    JSON.stringify(criteria) !== JSON.stringify(initialCriteria) ||
    JSON.stringify(variants) !== JSON.stringify(initialVariants);

  const setCriterion = (i: number, patch: Partial<Criterion>) => setCriteria((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const setVariant = (i: number, value: string) => setVariants((vs) => vs.map((v, j) => (j === i ? { ...v, instructions: value } : v)));

  return (
    <form action={action} className={ui.stack}>
      <input type="hidden" name="briefId" value={briefId} />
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
        <div className={ui.stack}>
          <div className={ui.field}>
            <label htmlFor="instructions" className={ui.label}>
              Instructions (Markdown)
            </label>
            <textarea
              id="instructions"
              name="instructions"
              className={clsx(ui.input, styles.source)}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              spellCheck
              required
              aria-describedby="instructions-hint"
            />
            <p id="instructions-hint" className={ui.hint}>
              Headings with ##, lists with -, code in ``` fences, images as ![description](https://…). Raw HTML is shown as text.
            </p>
          </div>
          {variants.map((v, i) => (
            <div key={v.id} className={ui.field}>
              <input type="hidden" name="variantId" value={v.id} />
              <label htmlFor={`variant-${v.id}`} className={ui.label}>
                Variant {v.label} (Markdown)
              </label>
              <textarea
                id={`variant-${v.id}`}
                name="variantInstructions"
                className={ui.input}
                rows={4}
                value={v.instructions}
                onChange={(e) => setVariant(i, e.target.value)}
                spellCheck
                required
              />
            </div>
          ))}
        </div>
        <section className={clsx(styles.preview, styles.stickyPreview)} aria-label="Preview">
          <p className={styles.previewLabel}>Preview: as the learner sees it</p>
          <h2 style={{ marginTop: 0 }}>{title}</h2>
          <Markdown source={preview} />
          {previewVariants.map((v) => (
            <section key={v.id}>
              <h3>Variant {v.label}</h3>
              <Markdown source={v.instructions} />
            </section>
          ))}
        </section>
      </div>

      {criteria.length ? (
        <fieldset className={ui.stack} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className={ui.label}>Criteria (Met / Not yet met)</legend>
          {criteria.map((c, i) => (
            <div key={c.id} className={ui.row}>
              <input type="hidden" name="criterionId" value={c.id} />
              <strong style={{ minWidth: "4rem" }}>{c.code}</strong>
              <div className={ui.field} style={{ flex: 2 }}>
                <label htmlFor={`label-${c.id}`} className={ui.srOnly}>
                  {c.code}: what the assessor checks
                </label>
                <input
                  id={`label-${c.id}`}
                  name="criterionLabel"
                  className={ui.input}
                  value={c.label}
                  onChange={(e) => setCriterion(i, { label: e.target.value })}
                  maxLength={500}
                  required
                />
              </div>
              <div className={ui.field} style={{ flex: 3 }}>
                <label htmlFor={`guidance-${c.id}`} className={ui.srOnly}>
                  {c.code}: what to look for
                </label>
                <textarea
                  id={`guidance-${c.id}`}
                  name="criterionGuidance"
                  className={ui.input}
                  rows={2}
                  placeholder="What to look for (optional)"
                  value={c.guidance}
                  onChange={(e) => setCriterion(i, { guidance: e.target.value })}
                />
              </div>
            </div>
          ))}
        </fieldset>
      ) : null}

      <div className={ui.field}>
        <label htmlFor="markingGuide" className={ui.label}>
          Marking guide (staff only, Markdown)
        </label>
        <textarea
          id="markingGuide"
          name="markingGuide"
          className={clsx(ui.input, styles.source)}
          style={{ minHeight: "16rem" }}
          value={guide}
          onChange={(e) => setGuide(e.target.value)}
          spellCheck
        />
      </div>

      {issues.length ? (
        <ul className={ui.bannerError} role="status">
          {issues.map((i) => (
            <li key={`${i.where}-${i.line}-${i.message}`}>
              {i.where}, line {i.line}: {i.message}
            </li>
          ))}
        </ul>
      ) : null}
      <div className={ui.row}>
        <SubmitButton type="submit" className={ui.button} disabled={pending || !changed || issues.length > 0}>
          {pending ? "Saving…" : "Save"}
        </SubmitButton>
        <Link href={back} className={ui.textButton}>
          Cancel
        </Link>
      </div>
      <p className={ui.hint}>The brief keeps one version, so this changes it in place. It still needs approval by an assessor and then a moderator.</p>
    </form>
  );
}
