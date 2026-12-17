"use client";

import { useActionState, useState } from "react";
import ui from "@/components/ui.module.css";
import styles from "./courses.module.css";
import type { FormState } from "../actions";
import {
  publishCourseAction,
  setCourseListingAction,
  unpublishCourseAction,
} from "../course-actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";
import { MultiSelectChips } from "@/components/MultiSelectChips";
import { Icon } from "@/components/Icon";
import { IconTip } from "@/components/IconTip";
import tip from "@/components/IconTip.module.css";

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

/** The course's Learn topics (design.md §14, 2026-12-06 "Several topics"). */
function TopicsField({
  id,
  course,
  topics,
}: {
  id: string;
  course: { topicIds: string[] };
  topics: { id: string; name: string }[];
}) {
  return (
    <MultiSelectChips
      id={id}
      name="topicId"
      label="Topics"
      options={topics.map((t) => ({ value: t.id, label: t.name }))}
      defaultValue={course.topicIds}
      emptyText="Other courses (no topic)"
      hint="The course shows under each topic on Learn. Leave empty to list it under “Other courses”."
    />
  );
}

export function CourseListingForm({
  course,
  topics,
}: {
  course: {
    id: string;
    title: string;
    topicIds: string[];
    summary: string | null;
  };
  topics: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(setCourseListingAction, {});
  return (
    <form action={action} className={ui.stack}>
      <Status state={state} />
      <input type="hidden" name="qualificationId" value={course.id} />
      <TopicsField id={`topics-${course.id}`} course={course} topics={topics} />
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
      <SubmitButton
        type="submit"
        className={styles.saveButton}
        disabled={pending}
      >
        Save {course.title}
      </SubmitButton>
    </form>
  );
}

/**
 * Publish a course: its Learn card's topics and description, then list it
 * (design.md §14, 2026-12-03). Also used on Staff → Import a course.
 */
export function PublishCourseForm({
  course,
  topics,
}: {
  course: {
    id: string;
    title: string;
    topicIds: string[];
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
      <TopicsField
        id={`publish-topics-${course.id}`}
        course={course}
        topics={topics}
      />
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
      <SubmitButton
        type="submit"
        className={styles.saveButton}
        disabled={pending}
      >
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
      {/* Icon action (design.md §14, 2026-12-09). */}
      <IconTip label="Unpublish">
        <SubmitButton
          type="submit"
          className={tip.iconAction}
          disabled={pending}
          aria-label={`Unpublish ${title}`}
        >
          <Icon name="lock" />
        </SubmitButton>
      </IconTip>
    </form>
  );
}
