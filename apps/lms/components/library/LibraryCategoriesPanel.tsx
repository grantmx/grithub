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
import { RowMenu } from "@/components/RowMenu";
import type { FormState } from "@/app/admin/actions";
import {
  deleteLibraryCategoryAction,
  reorderLibraryCategoriesAction,
  saveLibraryCategoryAction,
} from "@/app/admin/library-actions";
import { LIBRARY_CATEGORY_MAX } from "@/lib/library";
import styles from "@/app/admin/courses/courses.module.css";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";

type Category = { id: string; name: string; resources: number };

type Open =
  | { kind: "add" }
  | { kind: "rename"; category: Category }
  | { kind: "delete"; category: Category }
  | null;

const plural = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;

/** Move `id` to `index` within `order` (index counts the other items). */
function moveTo(order: string[], id: string, index: number): string[] {
  const rest = order.filter((x) => x !== id);
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, id);
  return rest;
}

const same = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * The Categories dialog on the library manager (design.md §14, 2026-12-15),
 * built like Admin → Courses → Topics: the categories learners see on the
 * Library page, in order. Drag the handle to reorder (saves on
 * drop); each category's ⋯ menu has Rename, Move up, Move down (the non-drag way,
 * WCAG 2.5.7) and Delete. Add, Rename and Delete swap the list for their form
 * inside the same dialog; Cancel or a successful save goes back to the list.
 */
export function LibraryCategoriesPanel({
  categories,
  onClose,
}: {
  categories: Category[];
  onClose: () => void;
}) {
  const byId = new Map(categories.map((t) => [t.id, t]));
  const saved = categories.map((t) => t.id);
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

  // Keep keyboard focus on a category's menu button after Move up / Move down.
  useEffect(() => {
    if (focusId)
      document.getElementById(`library-category-menu-${focusId}`)?.focus();
  }, [focusId, order]);

  function save(next: string[], note: string) {
    setStatus({});
    startTransition(async () => {
      setOptimisticOrder(next);
      const result = await reorderLibraryCategoriesAction(next);
      setStatus(result.error ? result : { success: `${note} Order saved.` });
    });
  }

  function move(category: Category, by: -1 | 1) {
    const index = order.indexOf(category.id);
    const next = moveTo(order, category.id, index + by);
    if (same(next, order)) return;
    setFocusId(category.id);
    save(
      next,
      `${category.name} moved to position ${next.indexOf(category.id) + 1} of ${next.length}.`,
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
    const category = byId.get(drag.id);
    if (category && !same(drag.order, order)) {
      save(
        drag.order,
        `${category.name} moved to position ${drag.order.indexOf(category.id) + 1} of ${drag.order.length}.`,
      );
    }
    setDrag(null);
  }

  function closeMenu(target: HTMLElement) {
    target.closest("details")?.removeAttribute("open");
  }

  // Back to the list, with focus on whatever opened the form.
  function back(focus: string = "library-category-add") {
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
        ? "Add a category"
        : open.kind === "rename"
          ? `Rename ${open.category.name}`
          : `Delete ${open.category.name}?`;
    const returnTo =
      open.kind === "add"
        ? "library-category-add"
        : `library-category-menu-${open.category.id}`;
    return (
      <Dialog title={title} onClose={onClose}>
        <div key={open.kind} className={styles.view}>
          {open.kind === "delete" ? (
            <DeleteCategoryForm
              category={open.category}
              onCancel={() => back(returnTo)}
              onDone={(m) => done(m)}
            />
          ) : (
            <CategoryNameForm
              category={open.kind === "rename" ? open.category : undefined}
              onCancel={() => back(returnTo)}
              onDone={(m) => done(m, returnTo)}
            />
          )}
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title="Categories" onClose={onClose}>
      <div key="list" className={styles.view}>
        <div className={styles.panelBareActions}>
          <button
            id="library-category-add"
            type="button"
            className={styles.addButton}
            onClick={() => setOpen({ kind: "add" })}
          >
            <Icon name="add" />
            Add a category
          </button>
        </div>
        <p className={ui.hint}>
          The Library shows these categories in this order, then “Other”. Drag{" "}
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
            No categories yet. Everything shows under &ldquo;Other&rdquo;.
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
                  <span className={styles.topicCount}>
                    {plural(t.resources)}
                  </span>
                </span>
                <RowMenu
                  summaryId={`library-category-menu-${t.id}`}
                  label={`Actions for ${t.name}`}
                  summary={<Icon name="more" />}
                >
                  <button
                    type="button"
                    className={styles.menuItem}
                    onClick={(e) => {
                      closeMenu(e.currentTarget);
                      setOpen({ kind: "rename", category: t });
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
                      setOpen({ kind: "delete", category: t });
                    }}
                  >
                    Delete
                  </button>
                </RowMenu>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Dialog>
  );
}

function CategoryNameForm({
  category,
  onCancel,
  onDone,
}: {
  category?: Category;
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(
    saveLibraryCategoryAction,
    {},
  );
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
      {category ? (
        <input type="hidden" name="categoryId" value={category.id} />
      ) : null}
      <div className={ui.field}>
        <label className={ui.label} htmlFor="library-category-name">
          Category name
        </label>
        <input
          id="library-category-name"
          name="name"
          className={ui.input}
          defaultValue={category?.name}
          maxLength={LIBRARY_CATEGORY_MAX}
          required
          autoFocus
          aria-describedby="library-category-name-hint"
        />
        <p id="library-category-name-hint" className={ui.hint}>
          {category
            ? `Up to ${LIBRARY_CATEGORY_MAX} characters.`
            : `Up to ${LIBRARY_CATEGORY_MAX} characters. New categories go to the end of the list.`}
        </p>
      </div>
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          {category ? "Save" : "Add category"}
        </SubmitButton>
      </DialogActions>
    </form>
  );
}

function DeleteCategoryForm({
  category,
  onCancel,
  onDone,
}: {
  category: Category;
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(
    deleteLibraryCategoryAction,
    {},
  );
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
      <input type="hidden" name="categoryId" value={category.id} />
      <p>
        {category.resources === 0
          ? "No items are in this category. It comes off the Library page."
          : `${plural(category.resources)} ${category.resources === 1 ? "is" : "are"} in this category. Move ${category.resources === 1 ? "it" : "them"} to another category (Edit on each item) before deleting it.`}
      </p>
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton
          type="submit"
          className={ui.danger}
          disabled={pending || category.resources > 0}
        >
          Delete category
        </SubmitButton>
      </DialogActions>
    </form>
  );
}
