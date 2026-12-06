"use client";

import {
  useActionState,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Icon } from "@/components/Icon";
import ui from "@/components/ui.module.css";
import type { FormState } from "../actions";
import {
  deleteTopicAction,
  reorderTopicsAction,
  saveTopicAction,
} from "../course-actions";
import styles from "./courses.module.css";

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
 * Admin → Courses, right-hand column (design.md §14, 2026-12-06): the topics
 * learners see on Learn, in order. Drag the handle to reorder (saves on drop);
 * each topic's ⋯ menu has Rename, Move up, Move down (the non-drag way, WCAG
 * 2.5.7) and Delete. Add and Rename open a dialog; Delete asks first.
 */
export function TopicsPanel({ topics }: { topics: Topic[] }) {
  const byId = new Map(topics.map((t) => [t.id, t]));
  const saved = topics.map((t) => t.id);
  const [order, setOptimisticOrder] = useOptimistic(saved);
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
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
    save(next, `${topic.name} moved to position ${next.indexOf(topic.id) + 1} of ${next.length}.`);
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

  function done(message: string) {
    setOpen(null);
    setStatus({ success: message });
  }

  return (
    <section className={styles.panel} aria-labelledby="topics-heading">
      <div className={ui.spread}>
        <h2 id="topics-heading" className={ui.h2}>
          Topics
        </h2>
        <button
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
          <p role="status" className={ui.bannerSuccess}>
            {status.success}
          </p>
        ) : null}
      </div>
      {status.error ? (
        <p role="alert" className={ui.bannerError}>
          {status.error}
        </p>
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
              className={drag?.id === t.id ? styles.topicDragging : styles.topic}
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
                <summary id={`topic-menu-${t.id}`} aria-label={`Actions for ${t.name}`}>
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

      {open?.kind === "add" ? (
        <TopicNameDialog onClose={() => setOpen(null)} onDone={done} />
      ) : open?.kind === "rename" ? (
        <TopicNameDialog topic={open.topic} onClose={() => setOpen(null)} onDone={done} />
      ) : open?.kind === "delete" ? (
        <DeleteTopicDialog topic={open.topic} onClose={() => setOpen(null)} onDone={done} />
      ) : null}
    </section>
  );
}

/** A modal dialog opened on mount; Escape or Cancel closes it. */
function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="topic-dialog-title"
      onClose={onClose}
    >
      <h2 id="topic-dialog-title" className={ui.h2}>
        {title}
      </h2>
      {children}
    </dialog>
  );
}

function TopicNameDialog({
  topic,
  onClose,
  onDone,
}: {
  topic?: Topic;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(saveTopicAction, {});
  useEffect(() => {
    if (state.success) onDone(state.success);
  }, [state, onDone]);
  return (
    <Dialog title={topic ? `Rename ${topic.name}` : "Add a topic"} onClose={onClose}>
      <form action={action} className={ui.stack}>
        {state.error ? (
          <p role="alert" className={ui.bannerError}>
            {state.error}
          </p>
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
        <div className={styles.dialogActions}>
          <button type="button" className={ui.secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={ui.button} disabled={pending}>
            {topic ? "Save" : "Add topic"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteTopicDialog({
  topic,
  onClose,
  onDone,
}: {
  topic: Topic;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(deleteTopicAction, {});
  useEffect(() => {
    if (state.success) onDone(state.success);
  }, [state, onDone]);
  return (
    <Dialog title={`Delete ${topic.name}?`} onClose={onClose}>
      <form action={action} className={ui.stack}>
        {state.error ? (
          <p role="alert" className={ui.bannerError}>
            {state.error}
          </p>
        ) : null}
        <input type="hidden" name="topicId" value={topic.id} />
        <p>
          {topic.courses === 0
            ? "No courses use this topic."
            : `Its ${plural(topic.courses)} will show under “Other courses” on Learn until you give them another topic.`}
        </p>
        <div className={styles.dialogActions}>
          <button type="button" className={ui.secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={ui.danger} disabled={pending}>
            Delete topic
          </button>
        </div>
      </form>
    </Dialog>
  );
}
