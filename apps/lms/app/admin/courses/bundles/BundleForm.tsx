"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { Alert } from "@/components/Alert";
import { Icon } from "@/components/Icon";
import { SubmitButton } from "@/components/SubmitButton";
import learn from "@/components/learn/learn.module.css";
import ui from "@/components/ui.module.css";
import { BUNDLE_SUMMARY_MAX, BUNDLE_TITLE_MAX, MIN_BUNDLE_COURSES, bundleCoverPath } from "@/lib/bundleOffer";
import { formatPrice, priceLabel } from "@/lib/courseOffer";
import type { BundleChoice } from "@/lib/server/bundles";
import styles from "../courses.module.css";

type Status = { ok: true; message: string; bundleId?: string } | { ok: false; error: string } | null;

/**
 * New / Edit bundle (design.md §14, 2026-12-13): name, description, cover
 * (same rules as course covers), and a checkbox list of every published
 * course with its price label. Unpriced accredited programmes are greyed out.
 * A running total underneath. Posts to /api/admin/bundle; works without
 * JavaScript (the page reloads with the outcome).
 */
export function BundleForm({
  bundle,
  choices,
  initial,
}: {
  bundle: {
    id: string;
    title: string;
    summary: string | null;
    published: boolean;
    courseIds: string[];
    cover: { alt: string; version: string } | null;
  } | null;
  choices: BundleChoice[];
  initial: Status;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>(initial);
  const [pending, setPending] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set(bundle?.courseIds ?? []));
  const [chosen, setChosen] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);
  useEffect(() => () => {
    if (chosen) URL.revokeObjectURL(chosen);
  }, [chosen]);

  // Courses in the bundle that are no longer published still show, ticked, so they can be removed.
  const shown = choices.filter((c) => c.published || picked.has(c.id));
  const selling = shown.filter((c) => picked.has(c.id) && c.published && !(c.kind === "accredited" && c.priceCents === null));
  const total = selling.reduce((t, c) => t + (c.priceCents ?? 0), 0);
  const hasImage = Boolean(chosen) || (Boolean(bundle?.cover) && !remove);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/bundle", { method: "POST", body: new FormData(e.currentTarget), headers: { Accept: "application/json" } });
      const data = (await res.json().catch(() => null)) as Status;
      if (data?.ok && !bundle && data.bundleId) {
        router.push(`/admin/courses/bundles/${data.bundleId}/edit?saved=1`);
        return;
      }
      setStatus(data ?? { ok: false, error: "Something went wrong. Nothing was saved." });
      if (data?.ok) {
        setChosen(null);
        setRemove(false);
        router.refresh();
      }
    } catch {
      setStatus({ ok: false, error: "You seem to be offline. Nothing was saved." });
    } finally {
      setPending(false);
    }
  }

  return (
    <form action="/api/admin/bundle" method="post" encType="multipart/form-data" onSubmit={onSubmit} className={ui.stack}>
      {bundle ? <input type="hidden" name="bundleId" value={bundle.id} /> : null}
      {status?.ok ? (
        <Alert role="status" tone="success">
          {status.message}
        </Alert>
      ) : null}
      {status && !status.ok ? (
        <Alert role="alert" tone="error">
          {status.error}
        </Alert>
      ) : null}

      <div className={ui.field}>
        <label className={ui.label} htmlFor="bundle-title">
          Name
        </label>
        <input id="bundle-title" name="title" className={ui.input} placeholder=" " required minLength={2} maxLength={BUNDLE_TITLE_MAX} defaultValue={bundle?.title ?? ""} />
      </div>
      <div className={ui.field}>
        <label className={ui.label} htmlFor="bundle-summary">
          Short description
        </label>
        <textarea id="bundle-summary" name="summary" className={ui.textarea} placeholder=" " maxLength={BUNDLE_SUMMARY_MAX} defaultValue={bundle?.summary ?? ""} aria-describedby="bundle-summary-hint" />
        <p id="bundle-summary-hint" className={ui.hint}>
          Shown on the bundle&apos;s card and page. Up to {BUNDLE_SUMMARY_MAX} characters.
        </p>
      </div>

      <fieldset className={styles.group}>
        <legend className={ui.label}>Cover image</legend>
        <div className={styles.coverRow}>
          <div className={clsx(learn.cardMedia, styles.coverPreview)}>
            {chosen ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={chosen} alt="Preview of the chosen image, cropped to 16:9" />
            ) : bundle?.cover && !remove ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={bundleCoverPath(bundle.id, bundle.cover.version)} alt={bundle.cover.alt} />
            ) : (
              <span className={learn.cardMediaTile} aria-hidden="true">
                <Icon name="courses" size={40} />
              </span>
            )}
          </div>
          <div className={ui.stack}>
            <div className={ui.field}>
              <label className={ui.label} htmlFor="bundle-cover">
                {bundle?.cover ? "Replace image" : "Choose image"}
              </label>
              <input
                id="bundle-cover"
                name="cover"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className={styles.file}
                aria-describedby="bundle-cover-hint"
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0];
                  setChosen(f ? URL.createObjectURL(f) : null);
                  if (f) setRemove(false);
                }}
              />
              <p id="bundle-cover-hint" className={ui.hint}>
                JPG, PNG or WebP, up to 4 MB. It is cropped from the centre to 16:9 and saved small (640×360).
              </p>
            </div>
            <div className={ui.field}>
              <label className={ui.label} htmlFor="bundle-alt">
                Alt text
              </label>
              <input id="bundle-alt" name="coverAlt" className={ui.input} placeholder=" " maxLength={200} defaultValue={bundle?.cover?.alt ?? ""} required={hasImage} />
            </div>
            {bundle?.cover ? (
              <label className={ui.checkbox}>
                <input type="checkbox" name="removeCover" value="1" checked={remove} disabled={Boolean(chosen)} onChange={(e) => setRemove(e.currentTarget.checked)} />
                <span>Remove image (the card shows the tile instead)</span>
              </label>
            ) : null}
          </div>
        </div>
      </fieldset>

      <fieldset className={styles.group} aria-describedby="bundle-total">
        <legend className={ui.label}>Courses</legend>
        {shown.length === 0 ? <p className={ui.muted}>No published courses yet.</p> : null}
        {shown.map((c) => {
          const unpriced = c.kind === "accredited" && c.priceCents === null;
          const label = priceLabel(c);
          return (
            <label key={c.id} className={ui.checkbox}>
              <input
                type="checkbox"
                name="courseId"
                value={c.id}
                checked={picked.has(c.id)}
                disabled={unpriced && !picked.has(c.id)}
                onChange={(e) => {
                  const next = new Set(picked);
                  if (e.currentTarget.checked) next.add(c.id);
                  else next.delete(c.id);
                  setPicked(next);
                }}
              />
              <span className={unpriced ? ui.muted : undefined}>
                {c.title} · {label ?? "No price, so it can't be bundled"}
                {!c.published ? <span className={ui.hint}> · Not published, so it isn&apos;t sold</span> : null}
              </span>
            </label>
          );
        })}
        <p id="bundle-total" className={ui.hint} aria-live="polite">
          {selling.length} {selling.length === 1 ? "course" : "courses"} on sale · Total {formatPrice(total)}
          {selling.length < MIN_BUNDLE_COURSES ? ` · Needs at least ${MIN_BUNDLE_COURSES} to publish` : ""}
        </p>
      </fieldset>

      <div className={ui.row}>
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          {pending ? "Saving…" : bundle ? "Save bundle" : "Create bundle"}
        </SubmitButton>
      </div>
    </form>
  );
}
