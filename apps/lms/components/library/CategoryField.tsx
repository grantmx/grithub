"use client";

import { useId, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { addLibraryCategoryAction } from "@/app/admin/library-actions";
import { Alert } from "@/components/Alert";
import { Dialog, DialogActions } from "@/components/Dialog";
import { MultiSelectChips } from "@/components/MultiSelectChips";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import { LIBRARY_CATEGORY_MAX } from "@/lib/library";
import styles from "./library.module.css";

type Category = { id: string; name: string };

/**
 * The Categories field in the library's add and edit dialogs (design.md §14,
 * 2026-12-15): the chip multi-select used for course topics (an item can be in
 * several categories), with an **Add a category** link under it that opens a
 * small dialog on top. The new category is created straight away, added to
 * the end of the order and picked here, so nobody has to close the dialog
 * they're in.
 */
export function CategoryField({
  categories,
  initial,
}: {
  categories: Category[];
  initial?: string[];
}) {
  const id = useId();
  const [added, setAdded] = useState<Category[]>([]);
  const [value, setValue] = useState<string[]>(initial ?? []);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState("");
  // The page refreshes after the add, so a new category may arrive in both lists.
  const all = [
    ...categories,
    ...added.filter((a) => !categories.some((c) => c.id === a.id)),
  ];

  return (
    <div className={styles.categoryField}>
      <MultiSelectChips
        id={`${id}-categories`}
        name="categoryId"
        label="Categories"
        options={all.map((c) => ({ value: c.id, label: c.name }))}
        value={value}
        onChange={setValue}
        emptyText="Other (no category)"
        hint={
          all.length === 0
            ? "No categories yet. Without one, it shows under “Other”."
            : "It shows under each category picked. Leave empty for “Other”."
        }
      />
      <div className={styles.categoryActions}>
        <button
          id={`${id}-add-category`}
          type="button"
          className={ui.textButton}
          onClick={() => setAdding(true)}
        >
          Add a category
        </button>
        <span className={ui.hint} aria-live="polite">
          {note}
        </span>
      </div>
      {adding
        ? createPortal(
            <AddCategoryDialog
              onClose={() => {
                setAdding(false);
                requestAnimationFrame(() =>
                  document.getElementById(`${id}-add-category`)?.focus(),
                );
              }}
              onAdded={(c) => {
                setAdded((xs) => [...xs, c]);
                setValue((v) => [...v, c.id]);
                setNote(`“${c.name}” added and picked.`);
                setAdding(false);
                requestAnimationFrame(() =>
                  document.getElementById(`${id}-categories`)?.focus(),
                );
              }}
            />,
            document.body,
          )
        : null}
    </div>
  );
}

/** The small dialog: one name box. Rendered at the body so its form isn't inside the item's form. */
function AddCategoryDialog({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (c: Category) => void;
}) {
  const id = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!name.trim()) return setError("Enter a category name.");
    setError("");
    start(async () => {
      const r = await addLibraryCategoryAction(name);
      if (r.error || !r.id)
        return setError(r.error ?? "Couldn't add the category.");
      onAdded({ id: r.id, name: r.name ?? name.trim() });
    });
  }

  return (
    <Dialog title="Add a category" onClose={onClose}>
      <form onSubmit={submit} className={ui.stack}>
        {error ? (
          <Alert role="alert" tone="error">
            {error}
          </Alert>
        ) : null}
        <div className={ui.field}>
          <label className={ui.label} htmlFor={`${id}-name`}>
            Category name
          </label>
          <input
            id={`${id}-name`}
            className={ui.input}
            placeholder=" "
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={LIBRARY_CATEGORY_MAX}
            required
            autoFocus
            aria-describedby={`${id}-hint`}
          />
          <p id={`${id}-hint`} className={ui.hint}>
            Up to {LIBRARY_CATEGORY_MAX} characters. It goes to the end of the
            list; reorder with Categories.
          </p>
        </div>
        <DialogActions>
          <button
            type="button"
            className={ui.secondary}
            onClick={onClose}
            disabled={pending}
          >
            Cancel
          </button>
          <SubmitButton type="submit" className={ui.button} pending={pending}>
            Add category
          </SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}
