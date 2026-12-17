"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import clsx from "clsx";
import { Alert } from "@/components/Alert";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import { WELCOME_MAX, estimateSpokenSeconds } from "@/lib/courseWelcome";
import { postCoursePage, type Status } from "./CoursePageForm";
import styles from "./courses.module.css";

/**
 * Admin → Courses → Edit: everything about Fundisa in its own panel and save
 * (design.md §14, 2026-12-17): her welcome script and its current recording
 * (2026-12-13), and the coding partner setting (2026-12-11). Posts to
 * /api/admin/course-page with only these fields (panel=fundisa), so the
 * course page's unsaved edits are not touched. Works without JavaScript: the
 * page reloads with the outcome in `initial`.
 */
export function FundisaForm({
  course,
  initial,
}: {
  course: {
    id: string;
    title: string;
    codingPartner: boolean;
    welcomeScript: string | null;
    welcome: { src: string; durationSeconds: number } | null;
  };
  initial: Status;
}) {
  const router = useRouter();
  const id = course.id;
  const [status, setStatus] = useState<Status>(initial);
  const [pending, setPending] = useState(false);
  const [welcome, setWelcome] = useState(course.welcomeScript ?? "");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setStatus(null);
    const data = await postCoursePage(e.currentTarget);
    setStatus(data);
    if (data?.ok) router.refresh();
    setPending(false);
  }

  return (
    <form
      action="/api/admin/course-page"
      method="post"
      encType="multipart/form-data"
      onSubmit={onSubmit}
      className={ui.stack}
      aria-labelledby={`fundisa-${id}`}
    >
      <h2 id={`fundisa-${id}`} className={ui.h2}>
        Fundisa
      </h2>
      <input type="hidden" name="qualificationId" value={id} />
      <input type="hidden" name="panel" value="fundisa" />

      {/* ---- Welcome script and its recording on one line (design.md §14,
          2026-12-13; 2026-12-17) ------------------------------------------ */}
      <div className={styles.inlineRow}>
        <div className={clsx(ui.field, styles.inlineWide)}>
          <label className={ui.label} htmlFor={`welcome-${id}`}>
            Welcome script
          </label>
          <textarea
            id={`welcome-${id}`}
            name="welcomeScript"
            className={ui.textarea}
            placeholder=" "
            rows={6}
            value={welcome}
            maxLength={WELCOME_MAX}
            onChange={(e) => setWelcome(e.currentTarget.value)}
            spellCheck
            aria-describedby={`welcome-hint-${id}`}
          />
          <p id={`welcome-hint-${id}`} className={ui.hint}>
            What Fundisa says when a learner opens this course&apos;s home page,
            in plain spoken sentences. It is also shown as the transcript.
            Saving a changed script records it, which can take up to half a
            minute. Leave blank for no welcome. {welcome.length}/{WELCOME_MAX}
            {welcome.trim()
              ? ` · about ${estimateSpokenSeconds(welcome.trim().length)} seconds`
              : ""}
          </p>
        </div>

        {course.welcome ? (
          <div className={clsx(ui.field, styles.inlineAudio)}>
            <span className={ui.label}>Current recording</span>
            <audio
              controls
              preload="none"
              src={course.welcome.src}
              aria-label={`Fundisa's welcome for ${course.title}`}
            />
          </div>
        ) : null}
      </div>

      {/* ---- Coding partner (design.md §14, 2026-12-11) ---------------------- */}
      <fieldset className={styles.group}>
        <legend className={ui.label}>Coding partner</legend>
        <input type="hidden" name="codingPartnerShown" value="1" />
        <label className={ui.checkbox}>
          <input
            type="checkbox"
            name="codingPartner"
            value="1"
            defaultChecked={course.codingPartner}
            aria-describedby={`coding-hint-${id}`}
          />
          <span>Coding course: show Fundisa&apos;s chat and code editor</span>
        </label>
        <p id={`coding-hint-${id}`} className={ui.hint}>
          For HTML, CSS and JavaScript courses. Learners open it from the
          narration orb on a laptop.
        </p>
      </fieldset>

      {status ? (
        <Alert
          role={status.ok ? "status" : "alert"}
          tone={status.ok ? "success" : "error"}
        >
          {status.ok ? status.message : status.error}
        </Alert>
      ) : null}
      <SubmitButton
        type="submit"
        className={styles.saveButton}
        disabled={pending}
      >
        {pending ? "Saving…" : "Save Fundisa's settings"}
      </SubmitButton>
    </form>
  );
}
