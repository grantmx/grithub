"use client";

import { useActionState, useState } from "react";
import ui from "@/components/ui.module.css";
import type { FormState } from "../actions";
import {
  publishCourseAction,
  setCourseListingAction,
  unpublishCourseAction,
} from "../course-actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";

const SUMMARY_MAX = 300;

function Status({ state }: { state: FormState }) {
  if (state.error)
    return (
      <Alert role="alert" tone="error">
        {state.error}
      </Alert>
    );
  if (state.success)
    return (
      <Alert role="status" tone="success">
        {state.success}
      </Alert>
    );
  return null;
}

export function CourseListingForm({
  course,
  topics,
}: {
  course: {
    id: string;
    title: string;
    topicId: string | null;
    summary: string | null;
  };
  topics: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(setCourseListingAction, {});
  return (
    <form action={action} className={ui.stack}>
      <Status state={state} />
      <input type="hidden" name="qualificationId" value={course.id} />
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`topic-${course.id}`}>
          Topic
        </label>
        <select
          id={`topic-${course.id}`}
          name="topicId"
          className={ui.select}
          defaultValue={course.topicId ?? ""}
        >
          <option value="">Other courses (no topic)</option>
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`summary-${course.id}`}>
          Short description
        </label>
        <textarea
          id={`summary-${course.id}`}
          name="summary"
          className={ui.textarea}
          rows={2}
          maxLength={SUMMARY_MAX}
          defaultValue={course.summary ?? ""}
          aria-describedby={`summary-hint-${course.id}`}
        />
        <p id={`summary-hint-${course.id}`} className={ui.hint}>
          One or two sentences, up to {SUMMARY_MAX} characters. Learners see it
          on the Learn page.
        </p>
      </div>
      <SubmitButton type="submit" className={ui.secondary} disabled={pending}>
        Save {course.title}
      </SubmitButton>
    </form>
  );
}

/**
 * Publish a course: its Learn card's topic and description, then list it
 * (design.md §14, 2026-12-03). Also used on Staff → Import a course.
 */
export function PublishCourseForm({
  course,
  topics,
}: {
  course: {
    id: string;
    title: string;
    topicId: string | null;
    summary: string | null;
  };
  topics: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(publishCourseAction, {});
  const [length, setLength] = useState(course.summary?.length ?? 0);
  if (state.success) return <Status state={state} />;
  return (
    <form action={action} className={ui.stack}>
      <Status state={state} />
      <input type="hidden" name="qualificationId" value={course.id} />
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`publish-topic-${course.id}`}>
          Topic
        </label>
        <select
          id={`publish-topic-${course.id}`}
          name="topicId"
          className={ui.select}
          defaultValue={course.topicId ?? ""}
        >
          <option value="">Other courses (no topic)</option>
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`publish-summary-${course.id}`}>
          Short description
        </label>
        <textarea
          id={`publish-summary-${course.id}`}
          name="summary"
          className={ui.textarea}
          rows={3}
          maxLength={SUMMARY_MAX}
          defaultValue={course.summary ?? ""}
          onChange={(e) => setLength(e.currentTarget.value.length)}
          aria-describedby={`publish-summary-hint-${course.id}`}
        />
        <p id={`publish-summary-hint-${course.id}`} className={ui.hint}>
          Learners see it on the course card. {length}/{SUMMARY_MAX}
        </p>
      </div>
      <SubmitButton type="submit" className={ui.button} disabled={pending}>
        Publish {course.title}
      </SubmitButton>
    </form>
  );
}

/** Take a course off Learn. Enrolled learners keep their access. */
export function UnpublishCourseForm({
  courseId,
  title,
}: {
  courseId: string;
  title: string;
}) {
  const [state, action, pending] = useActionState(unpublishCourseAction, {});
  return (
    <form action={action}>
      <Status state={state} />
      <input type="hidden" name="qualificationId" value={courseId} />
      <SubmitButton
        type="submit"
        className={ui.textButton}
        disabled={pending}
        aria-label={`Unpublish ${title}`}
      >
        Unpublish
      </SubmitButton>
    </form>
  );
}
