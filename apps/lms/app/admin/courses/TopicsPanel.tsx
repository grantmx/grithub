"use client";

import {
  useActionState,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Dialog, DialogActions } from "@/components/Dialog";
import { Icon } from "@/components/Icon";
import ui from "@/components/ui.module.css";
import type { FormState } from "../actions";
import {
  deleteTopicAction,
  reorderTopicsAction,
  saveTopicAction,
} from "../course-actions";
import styles from "./courses.module.css";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";

const TOPIC_NAME_MAX = 60;

type Topic = { id: string; name: string; courses: number };

type Open =
  | { kind: "add" }
  | { kind: "rename"; topic: Topic }
  | { kind: "delete"; topic: Topic }
  | null;

const plural = (n: number) => `${n} ${n === 1 ? "course" : "courses"}`;

/** Move `id` to `index` within `order` (index counts the other items). */
function moveTo(order: string[], id: string, index: number): string[] {
  const rest = order.filter((x) => x !== id);
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, id);
  return rest;
}

const same = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * The Topics dialog on Admin → Courses (design.md §14, 2026-12-06): the
 * topics learners see on Learn, in order. Drag the handle to reorder (saves on
 * drop); each topic's ⋯ menu has Rename, Move up, Move down (the non-drag way,
 * WCAG 2.5.7) and Delete. Add, Rename and Delete swap the list for their form
 * inside the same dialog; Cancel or a successful save goes back to the list.
 */
export function TopicsPanel({
  topics,
  onClose,
}: {
  topics: Topic[];
  onClose: () => void;
}) {
  const byId = new Map(topics.map((t) => [t.id, t]));
  const saved = topics.map((t) => t.id);
  const [order, setOptimisticOrder] = useOptimistic(saved);
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(
    null,
  );
  const [status, setStatus] = useState<FormState>({});
  const [open, setOpen] = useState<Open>(null);
  const [pending, startTransition] = useTransition();
  const [focusId, setFocusId] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  const shown = (drag?.order ?? order).flatMap((id) => {
    const t = byId.get(id);
    return t ? [t] : [];
  });

  // Keep keyboard focus on a topic's menu button after Move up / Move down.
  useEffect(() => {
    if (focusId) document.getElementById(`topic-menu-${focusId}`)?.focus();
  }, [focusId, order]);

  function save(next: string[], note: string) {
    setStatus({});
    startTransition(async () => {
      setOptimisticOrder(next);
      const result = await reorderTopicsAction(next);
      setStatus(result.error ? result : { success: `${note} Order saved.` });
    });
  }

  function move(topic: Topic, by: -1 | 1) {
    const index = order.indexOf(topic.id);
    const next = moveTo(order, topic.id, index + by);
    if (same(next, order)) return;
    setFocusId(topic.id);
    save(
      next,
      `${topic.name} moved to position ${next.indexOf(topic.id) + 1} of ${next.length}.`,
    );
  }

  // Pointer-based drag (works for mouse, pen and touch alike).
  function onPointerDown(e: ReactPointerEvent<HTMLSpanElement>, id: string) {
    if (pending || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id, order });
  }

  function onPointerMove(e: ReactPointerEvent<HTMLSpanElement>) {
    if (!drag || !listRef.current) return;
    const rows = Array.from(
      listRef.current.querySelectorAll<HTMLElement>("[data-topic-id]"),
    ).filter((row) => row.dataset.topicId !== drag.id);
    const index = rows.filter((row) => {
      const box = row.getBoundingClientRect();
      return box.top + box.height / 2 < e.clientY;
    }).length;
    const next = moveTo(drag.order, drag.id, index);
    if (!same(next, drag.order)) setDrag({ id: drag.id, order: next });
  }

  function onPointerUp() {
    if (!drag) return;
    const topic = byId.get(drag.id);
    if (topic && !same(drag.order, order)) {
      save(
        drag.order,
        `${topic.name} moved to position ${drag.order.indexOf(topic.id) + 1} of ${drag.order.length}.`,
      );
    }
    setDrag(null);
  }

  function closeMenu(target: HTMLElement) {
    target.closest("details")?.removeAttribute("open");
  }

  // Back to the list, with focus on whatever opened the form.
  function back(focus: string = "topic-add") {
    setOpen(null);
    setFocusId(null);
    requestAnimationFrame(() => document.getElementById(focus)?.focus());
  }

  function done(message: string, focus?: string) {
    back(focus);
    setStatus({ success: message });
  }

  if (open) {
    const title =
      open.kind === "add"
        ? "Add a topic"
        : open.kind === "rename"
          ? `Rename ${open.topic.name}`
          : `Delete ${open.topic.name}?`;
    const returnTo =
      open.kind === "add" ? "topic-add" : `topic-menu-${open.topic.id}`;
    return (
      <Dialog title={title} onClose={onClose}>
        <div key={open.kind} className={styles.view}>
          {open.kind === "delete" ? (
            <DeleteTopicForm
              topic={open.topic}
              onCancel={() => back(returnTo)}
              onDone={(m) => done(m)}
            />
          ) : (
            <TopicNameForm
              topic={open.kind === "rename" ? open.topic : undefined}
              onCancel={() => back(returnTo)}
              onDone={(m) => done(m, returnTo)}
            />
          )}
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title="Topics" onClose={onClose}>
      <div key="list" className={styles.view}>
        <div className={styles.panelBareActions}>
          <button
            id="topic-add"
            type="button"
            className={styles.addButton}
            onClick={() => setOpen({ kind: "add" })}
          >
            <Icon name="add" />
            Add a topic
          </button>
        </div>
        <p className={ui.hint}>
          Learn lists courses under these topics, in this order. Drag{" "}
          <Icon name="drag" size={16} /> to reorder.
        </p>

        <div aria-live="polite">
          {status.success ? (
            <Alert role="status" tone="success">
              {status.success}
            </Alert>
          ) : null}
        </div>
        {status.error ? (
          <Alert role="alert" tone="error">
            {status.error}
          </Alert>
        ) : null}

        {shown.length === 0 ? (
          <p className={ui.muted}>
            No topics yet. Courses show under &ldquo;Other courses&rdquo;.
          </p>
        ) : (
          <ol ref={listRef} className={styles.topics}>
            {shown.map((t, i) => (
              <li
                key={t.id}
                data-topic-id={t.id}
                className={
                  drag?.id === t.id ? styles.topicDragging : styles.topic
                }
              >
                <span
                  className={styles.handle}
                  title="Drag to reorder"
                  aria-hidden
                  onPointerDown={(e) => onPointerDown(e, t.id)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={() => setDrag(null)}
                >
                  <Icon name="drag" />
                </span>
                <span className={styles.topicText}>
                  <span className={styles.topicName}>{t.name}</span>
                  <span className={styles.topicCount}>{plural(t.courses)}</span>
                </span>
                <details className={ui.menu}>
                  <summary
                    id={`topic-menu-${t.id}`}
                    aria-label={`Actions for ${t.name}`}
                  >
                    <Icon name="more" />
                  </summary>
                  <div className={ui.menuPanel}>
                    <button
                      type="button"
                      className={styles.menuItem}
                      onClick={(e) => {
                        closeMenu(e.currentTarget);
                        setOpen({ kind: "rename", topic: t });
                      }}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      className={styles.menuItem}
                      disabled={i === 0 || pending}
                      onClick={(e) => {
                        closeMenu(e.currentTarget);
                        move(t, -1);
                      }}
                    >
                      Move up
                    </button>
                    <button
                      type="button"
                      className={styles.menuItem}
                      disabled={i === shown.length - 1 || pending}
                      onClick={(e) => {
                        closeMenu(e.currentTarget);
                        move(t, 1);
                      }}
                    >
                      Move down
                    </button>
                    <button
                      type="button"
                      className={styles.menuItemDanger}
                      onClick={(e) => {
                        closeMenu(e.currentTarget);
                        setOpen({ kind: "delete", topic: t });
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </details>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Dialog>
  );
}

function TopicNameForm({
  topic,
  onCancel,
  onDone,
}: {
  topic?: Topic;
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(saveTopicAction, {});
  useEffect(() => {
    if (state.success) onDone(state.success);
  }, [state, onDone]);
  return (
    <form action={action} className={ui.stack}>
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      {topic ? <input type="hidden" name="topicId" value={topic.id} /> : null}
      <div className={ui.field}>
        <label className={ui.label} htmlFor="topic-name">
          Topic name
        </label>
        <input
          id="topic-name"
          name="name"
          className={ui.input}
          defaultValue={topic?.name}
          maxLength={TOPIC_NAME_MAX}
          required
          autoFocus
          aria-describedby="topic-name-hint"
        />
        <p id="topic-name-hint" className={ui.hint}>
          {topic
            ? `Up to ${TOPIC_NAME_MAX} characters.`
            : `Up to ${TOPIC_NAME_MAX} characters. New topics go to the end of the list.`}
        </p>
      </div>
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          {topic ? "Save" : "Add topic"}
        </SubmitButton>
      </DialogActions>
    </form>
  );
}

function DeleteTopicForm({
  topic,
  onCancel,
  onDone,
}: {
  topic: Topic;
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(deleteTopicAction, {});
  useEffect(() => {
    if (state.success) onDone(state.success);
  }, [state, onDone]);
  return (
    <form action={action} className={ui.stack}>
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      <input type="hidden" name="topicId" value={topic.id} />
      <p>
        {topic.courses === 0
          ? "No courses use this topic."
          : `It comes off its ${plural(topic.courses)}. Any that have no other topic will show under “Other courses” on Learn.`}
      </p>
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton type="submit" className={ui.danger} disabled={pending}>
          Delete topic
        </SubmitButton>
      </DialogActions>
    </form>
  );
}
