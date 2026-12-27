"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import learn from "@/components/learn/learn.module.css";
import review from "@/components/review/review.module.css";
import ui from "@/components/ui.module.css";
import { PRICE_NOTE_MAX, courseCoverPath } from "@/lib/courseOffer";
import { Markdown, validateMarkdown } from "@/lib/markdown";
import styles from "./courses.module.css";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";
import clsx from "clsx";

const OVERVIEW_MAX = 20_000;
const ALT_MAX = 200;
const SUBTITLE_MAX = 120;

export type Status =
  | { ok: true; message: string }
  | { ok: false; error: string }
  | null;

/**
 * Post a course-page panel to /api/admin/course-page (JSON back). Each panel
 * sends only its own fields; the server leaves the rest unchanged.
 */
export async function postCoursePage(form: HTMLFormElement): Promise<Status> {
  try {
    const res = await fetch("/api/admin/course-page", {
      method: "POST",
      body: new FormData(form),
      headers: { Accept: "application/json" },
    });
    const data = (await res.json().catch(() => null)) as Status;
    return (
      data ?? { ok: false, error: "Something went wrong. Nothing was saved." }
    );
  } catch {
    return { ok: false, error: "You seem to be offline. Nothing was saved." };
  }
}

/**
 * Admin → Courses → Edit, under the course's topic and description (design.md
 * §14, 2026-12-06): cover image, overview (Markdown with a live preview, as
 * in the lesson-text editor) and the price. Fundisa's welcome and the coding
 * partner setting have their own panel and save (FundisaForm, 2026-12-17). Posts to
 * /api/admin/course-page (covers are larger than a server action allows).
 * Works without JavaScript: the form posts and the page reloads with the
 * outcome in `initial`.
 */
export function CoursePageForm({
  course,
  initial,
}: {
  course: {
    id: string;
    title: string;
    kind: "accredited" | "short_course";
    overview: string | null;
    subtitle: string | null;
    priceCents: number | null;
    priceNote: string | null;
    cover: { alt: string; version: string } | null;
  };
  initial: Status;
}) {
  const router = useRouter();
  const id = course.id;
  const [status, setStatus] = useState<Status>(initial);
  const [pending, setPending] = useState(false);
  const [overview, setOverview] = useState(course.overview ?? "");
  const preview = useDeferredValue(overview);
  const issues = validateMarkdown(preview);
  const [chosen, setChosen] = useState<string | null>(null);
  const [paid, setPaid] = useState(course.priceCents !== null);

  // Free the local preview of a chosen file.
  useEffect(
    () => () => {
      if (chosen) URL.revokeObjectURL(chosen);
    },
    [chosen],
  );

  const hasImage = Boolean(chosen) || Boolean(course.cover);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setStatus(null);
    const data = await postCoursePage(e.currentTarget);
    setStatus(data);
    if (data?.ok) {
      setChosen(null);
      router.refresh();
    }
    setPending(false);
  }

  return (
    <form
      action="/api/admin/course-page"
      method="post"
      encType="multipart/form-data"
      onSubmit={onSubmit}
      className={ui.stack}
      aria-labelledby={`page-${id}`}
    >
      <h2 id={`page-${id}`} className={ui.h2}>
        Course page
      </h2>
      <input type="hidden" name="qualificationId" value={id} />

      {/* ---- Cover image ---------------------------------------------------- */}
      <fieldset className={styles.group}>
        <legend className={ui.label}>Cover image</legend>
        <div className={styles.coverRow}>
          <div className={clsx(learn.cardMedia, styles.coverPreview)}>
            {chosen ? (
              <Image
                unoptimized width={640} height={360}
                src={chosen}
                alt="Preview of the chosen image, cropped to 16:9"
              />
            ) : course.cover ? (
              <Image
                unoptimized width={640} height={360}
                src={courseCoverPath(id, course.cover.version)}
                alt={course.cover.alt}
              />
            ) : (
              <span className={learn.cardMediaTile} aria-hidden="true">
                <Icon name="courses" size={40} />
              </span>
            )}
          </div>
          {/* Picker and alt text side by side, right of the preview (§14, 2026-12-17). */}
          <div className={styles.inlineRow}>
            <div className={clsx(ui.field, styles.inlineWide)}>
              <label className={ui.label} htmlFor={`cover-${id}`}>
                {course.cover ? "Replace image" : "Choose image"}
              </label>
              <input
                id={`cover-${id}`}
                name="cover"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className={styles.file}
                aria-describedby={`cover-hint-${id}`}
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0];
                  setChosen(f ? URL.createObjectURL(f) : null);
                }}
              />
              <p id={`cover-hint-${id}`} className={ui.hint}>
                JPG, PNG or WebP, up to 4 MB. It is cropped from the centre to
                16:9 and saved small (640×360) for low-data phones.
              </p>
            </div>
            <div className={clsx(ui.field, styles.inlineWide)}>
              <label className={ui.label} htmlFor={`alt-${id}`}>
                Alt text
              </label>
              <input
                id={`alt-${id}`}
                name="coverAlt"
                className={ui.input}
                placeholder=" "
                maxLength={ALT_MAX}
                defaultValue={course.cover?.alt ?? ""}
                required={hasImage}
                aria-describedby={`alt-hint-${id}`}
              />
              <p id={`alt-hint-${id}`} className={ui.hint}>
                Describe the image for people who can&apos;t see it, e.g.
                &ldquo;A microphone on a desk&rdquo;.
              </p>
            </div>
          </div>
        </div>
      </fieldset>

      {/* ---- Subtitle ------------------------------------------------------- */}
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`subtitle-${id}`}>
          Subtitle
        </label>
        <input
          id={`subtitle-${id}`}
          name="subtitle"
          className={ui.input}
          placeholder=" "
          maxLength={SUBTITLE_MAX}
          defaultValue={course.subtitle ?? ""}
          aria-describedby={`subtitle-hint-${id}`}
        />
        <p id={`subtitle-hint-${id}`} className={ui.hint}>
          One line under the title on the course page and syllabus, e.g.
          &ldquo;Unlocking the power of conversational AI&rdquo;. Up to{" "}
          {SUBTITLE_MAX} characters.
        </p>
      </div>

      {/* ---- Overview: source above its preview (§14, 2026-12-17) ----------- */}
      <div className={styles.overviewEditor}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor={`overview-${id}`}>
            Overview (Markdown)
          </label>
          <textarea
            id={`overview-${id}`}
            name="overview"
            className={clsx(ui.textarea, styles.overview)}
            placeholder=" "
            value={overview}
            maxLength={OVERVIEW_MAX}
            onChange={(e) => setOverview(e.currentTarget.value)}
            spellCheck
            aria-describedby={`overview-hint-${id}`}
          />
          <p id={`overview-hint-${id}`} className={ui.hint}>
            Who it&apos;s for, what they&apos;ll learn and what they need.
            Headings with ##, lists with -. {overview.length}/{OVERVIEW_MAX}
          </p>
        </div>
        <section
          className={review.preview}
          aria-label={`Overview preview for ${course.title}`}
        >
          <p className={review.previewLabel}>Preview: as visitors see it</p>
          {preview.trim() ? (
            <Markdown source={preview} />
          ) : (
            <p className={ui.muted}>No overview yet.</p>
          )}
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

      {/* ---- Price ----------------------------------------------------------- */}
      {course.kind === "short_course" ? (
        <fieldset className={styles.group}>
          <legend className={ui.label}>Price</legend>
          <label className={ui.checkbox}>
            <input
              type="radio"
              name="price"
              value="free"
              checked={!paid}
              onChange={() => setPaid(false)}
            />
            <span>Free (learners can enrol straight away)</span>
          </label>
          <label className={ui.checkbox}>
            <input
              type="radio"
              name="price"
              value="paid"
              checked={paid}
              onChange={() => setPaid(true)}
            />
            <span>Paid</span>
          </label>
          {paid ? (
            <div className={clsx(ui.field, styles.price)}>
              <label className={ui.label} htmlFor={`rand-${id}`}>
                Amount in rand
              </label>
              <input
                id={`rand-${id}`}
                name="priceRand"
                className={ui.input}
                inputMode="decimal"
                placeholder="450"
                defaultValue={
                  course.priceCents ? String(course.priceCents / 100) : ""
                }
                required
                aria-describedby={`rand-hint-${id}`}
              />
              <p id={`rand-hint-${id}`} className={ui.hint}>
                Shown on the card and course page. Until payment is set up,
                learners can&apos;t enrol; they can tap &ldquo;I&apos;m
                interested&rdquo;.
              </p>
            </div>
          ) : null}
        </fieldset>
      ) : (
        // Accredited programmes: one amount, never "Free", and a note when the
        // price can vary (design.md §14, 2026-12-13).
        <fieldset className={styles.group}>
          <legend className={ui.label}>Price</legend>
          <input type="hidden" name="price" value="amount" />
          {/* Amount and note on one line (§14, 2026-12-17). */}
          <div className={styles.inlineRow}>
            <div className={clsx(ui.field, styles.inlineNarrow)}>
              <label className={ui.label} htmlFor={`rand-${id}`}>
                Amount in rand
              </label>
              <input
                id={`rand-${id}`}
                name="priceRand"
                className={ui.input}
                inputMode="decimal"
                placeholder="18000"
                defaultValue={
                  course.priceCents ? String(course.priceCents / 100) : ""
                }
                aria-describedby={`rand-hint-${id}`}
              />
              <p id={`rand-hint-${id}`} className={ui.hint}>
                Shown on the card and course page. Leave blank to show no price.
              </p>
            </div>
            <div className={clsx(ui.field, styles.inlineWide)}>
              <label className={ui.label} htmlFor={`price-note-${id}`}>
                Price note (optional)
              </label>
              <input
                id={`price-note-${id}`}
                name="priceNote"
                className={ui.input}
                placeholder=" "
                maxLength={PRICE_NOTE_MAX}
                defaultValue={course.priceNote ?? ""}
                aria-describedby={`price-note-hint-${id}`}
              />
              <p id={`price-note-hint-${id}`} className={ui.hint}>
                When the price can vary, say how, e.g. &ldquo;Bursaries and SETA
                funding available&rdquo;. The card then shows &ldquo;From&rdquo;
                before the amount, and the note shows under the price on the
                course page and syllabus.
              </p>
            </div>
          </div>
        </fieldset>
      )}

      {status ? (
        <Alert
          role={status.ok ? "status" : "alert"}
          tone={status.ok ? "success" : "error"}
        >
          {status.ok ? status.message : status.error}
        </Alert>
      ) : null}
      <p className={ui.hint}>
        Changes made here are kept when the course is imported again.
      </p>
      <SubmitButton
        type="submit"
        className={styles.saveButton}
        disabled={pending || issues.length > 0}
      >
        {pending ? "Saving…" : "Save course page"}
      </SubmitButton>
    </form>
  );
}
