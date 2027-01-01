"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Alert } from "@/components/Alert";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import type { CourseBookPanel } from "@/lib/server/courseBook";
import { setCourseBookAction } from "../course-actions";
import styles from "./courses.module.css";

/**
 * Admin → Courses → Edit: the course's digital book, its own panel and save
 * (design.md §14, 2027-01-01). Learners get a "Digital book" button beside
 * Start.
 */
export function CourseBookForm({ courseId, panel }: { courseId: string; panel: CourseBookPanel }) {
  const [state, action, pending] = useActionState(setCourseBookAction, {});
  // Controlled, so React's form reset after saving keeps the choice.
  const [selected, setSelected] = useState(panel.selectedId ?? "");
  return (
    <form action={action} className={ui.stack} aria-labelledby={`book-${courseId}`}>
      <h2 id={`book-${courseId}`} className={ui.h2}>
        Digital book
      </h2>
      <input type="hidden" name="qualificationId" value={courseId} />
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`book-item-${courseId}`}>
          Library item
        </label>
        <select
          id={`book-item-${courseId}`}
          name="resourceId"
          className={ui.select}
          value={selected}
          onChange={(e) => setSelected(e.currentTarget.value)}
          aria-describedby={`book-hint-${courseId}`}
        >
          <option value="">None</option>
          {panel.choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.published ? c.title : `${c.title} (hidden)`}
            </option>
          ))}
        </select>
        <p id={`book-hint-${courseId}`} className={ui.hint}>
          A file or link from the <Link href="/admin/library">Library</Link>. Learners on this course get a Digital book
          button beside Start. A hidden item shows no button.
        </p>
      </div>
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : state.success ? (
        <Alert role="status" tone="success">
          {state.success}
        </Alert>
      ) : null}
      <SubmitButton type="submit" className={styles.saveButton} disabled={pending}>
        {pending ? "Saving…" : "Save digital book"}
      </SubmitButton>
    </form>
  );
}
