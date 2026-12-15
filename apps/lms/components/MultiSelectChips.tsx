"use client";

import { useEffect, useId, useRef, useState } from "react";
import styles from "./MultiSelectChips.module.css";

export type MultiSelectOption = { value: string; label: string };

/** Add or remove one value, keeping the options' order (design.md §14, 2026-12-06). */
export function toggleValue(
  options: MultiSelectOption[],
  selected: string[],
  value: string,
): string[] {
  const next = new Set(selected);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return options.map((o) => o.value).filter((v) => next.has(v));
}

/** The highlighted option after a key press, or null if the key doesn't move it. */
export function nextActive(
  key: string,
  active: number,
  count: number,
): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowDown":
      return Math.min(active + 1, count - 1);
    case "ArrowUp":
      return Math.max(active - 1, 0);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/**
 * Multi-select with removable chips, in the style of Material UI's multiple
 * Select (design.md §14, 2026-12-06 "Several topics"). The field shows each
 * picked option as a chip with a × button; opening it shows every option with
 * a tick for the picked ones, and the list stays open so several can be picked
 * in a row (Escape, Tab or a click outside closes it). Submits one hidden
 * input per picked value under `name`, in the options' order.
 *
 * Keyboard: the field is a combobox (WAI-ARIA select-only pattern with a
 * multi-select listbox): Down/Up/Home/End move, Enter or Space picks or
 * unpicks, Backspace on the closed field removes the last chip.
 */
export function MultiSelectChips({
  id,
  name,
  label,
  options,
  defaultValue = [],
  emptyText,
  hint,
  value,
  onChange,
}: {
  id: string;
  name: string;
  label: string;
  options: MultiSelectOption[];
  defaultValue?: string[];
  /** Shown in the field when nothing is picked. */
  emptyText: string;
  hint?: string;
  /**
   * Controlled use (library categories, 2026-12-15): the picked values, so
   * the caller can pick an option it just created. Omit for uncontrolled.
   */
  value?: string[];
  onChange?: (next: string[]) => void;
}) {
  const known = new Set(options.map((o) => o.value));
  const [inner, setInner] = useState(() =>
    options
      .map((o) => o.value)
      .filter((v) => defaultValue.includes(v) && known.has(v)),
  );
  const selected = value
    ? options.map((o) => o.value).filter((v) => value.includes(v))
    : inner;
  const setSelected = (update: (s: string[]) => string[]) => {
    if (value) onChange?.(update(selected));
    else setInner(update);
  };
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [announce, setAnnounce] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const listId = `${id}-list${uid}`;
  const labelId = `${id}-label`;
  const hintId = hint ? `${id}-hint` : undefined;
  const optionId = (i: number) => `${listId}-opt-${i}`;
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document
      .getElementById(optionId(active))
      ?.scrollIntoView({ block: "nearest" });
    // optionId only depends on listId, which is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, active]);

  function toggle(value: string) {
    const wasPicked = selected.includes(value);
    setSelected((s) => toggleValue(options, s, value));
    setAnnounce(`${labelOf(value)} ${wasPicked ? "removed" : "added"}.`);
  }

  function openList() {
    if (options.length === 0) return;
    const first = options.findIndex((o) => selected.includes(o.value));
    setActive(first >= 0 ? first : 0);
    setOpen(true);
  }

  function remove(value: string) {
    toggle(value);
    triggerRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      } else if (e.key === "Backspace" && selected.length > 0) {
        e.preventDefault();
        toggle(selected[selected.length - 1]!);
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const option = options[active];
      if (option) toggle(option.value);
      return;
    }
    const next = nextActive(e.key, active, options.length);
    if (next !== null) {
      e.preventDefault();
      setActive(next);
    }
  }

  return (
    <div className={styles.root} ref={rootRef}>
      <span id={labelId} className={styles.label}>
        {label}
      </span>
      {selected.map((v) => (
        <input key={v} type="hidden" name={name} value={v} />
      ))}
      <div className={styles.anchor}>
        <div
          className={open ? styles.fieldOpen : styles.field}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("button")) return;
            triggerRef.current?.focus();
            if (open) setOpen(false);
            else openList();
          }}
        >
          {selected.length > 0 ? (
            <ul
              className={styles.chips}
              aria-label={`Selected ${label.toLowerCase()}`}
            >
              {selected.map((v) => (
                <li key={v} className={styles.chip}>
                  <span>{labelOf(v)}</span>
                  <button
                    type="button"
                    className={styles.chipRemove}
                    aria-label={`Remove ${labelOf(v)}`}
                    onClick={() => remove(v)}
                  >
                    <svg
                      viewBox="0 0 16 16"
                      width="14"
                      height="14"
                      aria-hidden="true"
                    >
                      <path
                        d="M4 4l8 8M12 4l-8 8"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div
            ref={triggerRef}
            id={id}
            role="combobox"
            tabIndex={0}
            className={styles.trigger}
            aria-labelledby={labelId}
            aria-describedby={hintId}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={listId}
            aria-activedescendant={open ? optionId(active) : undefined}
            onKeyDown={onKeyDown}
          >
            {selected.length === 0 ? (
              <span className={styles.placeholder}>{emptyText}</span>
            ) : (
              <span className={styles.srOnly}>
                {selected.length} selected. Press Down to change.
              </span>
            )}
          </div>
          <svg
            className={styles.caret}
            viewBox="0 0 16 16"
            width="16"
            height="16"
            aria-hidden="true"
          >
            <path
              d="M4 6l4 4 4-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <ul
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          aria-labelledby={labelId}
          className={styles.list}
          hidden={!open}
        >
          {options.map((o, i) => {
            const picked = selected.includes(o.value);
            return (
              <li
                key={o.value}
                id={optionId(i)}
                role="option"
                aria-selected={picked}
                className={i === active ? styles.optionActive : styles.option}
                onPointerDown={(e) => e.preventDefault()}
                onPointerMove={() => setActive(i)}
                onClick={() => {
                  setActive(i);
                  toggle(o.value);
                  triggerRef.current?.focus();
                }}
              >
                <span className={styles.tick} aria-hidden="true">
                  {picked ? "✓" : ""}
                </span>
                {o.label}
              </li>
            );
          })}
        </ul>
      </div>
      {hint ? (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      <p className={styles.srOnly} role="status" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
