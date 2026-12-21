"use client";

import Link from "next/link";
import { useId, useMemo, useRef, useEffect, useState } from "react";
import { Dialog, DialogActions } from "@/components/Dialog";
import { SubmitButton } from "@/components/SubmitButton";
import { NewTaskDialog, type ModuleOption } from "./NewTaskDialog";
import ui from "@/components/ui.module.css";
import styles from "@/components/review/review.module.css";
import clsx from "clsx";
import {
  DEFAULT_STATUS,
  courseOptions,
  filterBriefs,
  groupByCourse,
  isReady,
  type BriefGroup,
  type StatusFilter,
} from "@/lib/briefGroups";

export type BriefRow = {
  id: string;
  title: string;
  course: string;
  module: string;
  mode: "observed" | "submission";
  criteria: number;
  variants: number;
  maxAttempts: number;
  published: boolean;
  /** Why a draft can't be published yet; null when it is ready. */
  blocker: string | null;
};

const STATUS_LABELS: Record<StatusFilter, string> = {
  drafts: "Drafts",
  ready: "Ready to publish",
  published: "Published",
  all: "All",
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Admin → Practical tasks (design.md §14, 2026-12-21): filter by status and
 * course (opens on Drafts), then one folded block per course. A checkbox on
 * every draft that is ready to publish; ticking one shows "Publish n tasks" at
 * the right of the heading, which opens a dialog listing the tasks before
 * anything is published.
 */
export function BriefTable({
  rows,
  publishAction,
  modules,
  createAction,
}: {
  rows: BriefRow[];
  publishAction: (form: FormData) => Promise<void>;
  modules: ModuleOption[];
  createAction: (form: FormData) => Promise<void>;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<StatusFilter>(DEFAULT_STATUS);
  const [course, setCourse] = useState("");
  const baseId = useId();

  const courses = useMemo(() => courseOptions(rows), [rows]);
  const visible = useMemo(() => filterBriefs(rows, status, course), [rows, status, course]);
  const groups = useMemo(() => groupByCourse(visible), [visible]);
  const counts = useMemo(() => {
    const inCourse = course === "" ? rows : rows.filter((r) => r.course === course);
    return {
      drafts: inCourse.filter((r) => !r.published).length,
      ready: inCourse.filter(isReady).length,
      published: inCourse.filter((r) => r.published).length,
      all: inCourse.length,
    } satisfies Record<StatusFilter, number>;
  }, [rows, course]);

  // Only what is on screen can be published, so a filter never leaves hidden ticks behind.
  const chosen = visible.filter((r) => isReady(r) && selected.has(r.id));

  function toggle(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleMany(ids: string[], on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  const count = chosen.length;
  const label = `Publish ${count} ${count === 1 ? "task" : "tasks"}`;
  const readyHere = visible.filter(isReady).length;

  return (
    <>
      <div className={ui.spread}>
        <h1 className={ui.h1} style={{ margin: 0 }}>
          Practical tasks
        </h1>
        <div className={ui.row}>
          {count > 0 ? (
            <button
              type="button"
              className={ui.button}
              onClick={() => setConfirming(true)}
            >
              {label}
            </button>
          ) : null}
          <NewTaskDialog modules={modules} createAction={createAction} />
        </div>
      </div>

      <div className={ui.row} role="group" aria-label="Filter practical tasks">
        <div className={ui.field} style={{ minWidth: "22rem" }}>
          <label htmlFor={`${baseId}-status`} className={ui.label}>
            Show
          </label>
          <select
            id={`${baseId}-status`}
            className={ui.select}
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
          >
            {(Object.keys(STATUS_LABELS) as StatusFilter[]).map((k) => (
              <option key={k} value={k}>
                {STATUS_LABELS[k]} ({counts[k]})
              </option>
            ))}
          </select>
        </div>
        <div className={ui.field} style={{ minWidth: "28rem" }}>
          <label htmlFor={`${baseId}-course`} className={ui.label}>
            Course
          </label>
          <select
            id={`${baseId}-course`}
            className={ui.select}
            value={course}
            onChange={(e) => setCourse(e.target.value)}
          >
            <option value="">All courses</option>
            {courses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className={ui.hint} aria-live="polite">
        {visible.length === 0
          ? "No tasks match these filters."
          : `${plural(visible.length, "task", "tasks")} in ${plural(groups.length, "course", "courses")}. `}
        {readyHere === 0
          ? "No drafts here are ready to publish."
          : `${plural(readyHere, "draft is", "drafts are")} ready to publish (approved, with criteria and variants). Tick them to publish together.`}
      </p>

      {groups.map((g) => (
        <CourseBlock
          key={g.course}
          group={g}
          // A single course opens by itself; several stay folded until opened.
          defaultOpen={groups.length === 1}
          selected={selected}
          onToggle={toggle}
          onToggleMany={toggleMany}
        />
      ))}

      {confirming && count > 0 ? (
        <Dialog title={label} onClose={() => setConfirming(false)}>
          <form action={publishAction} className={ui.stack}>
            <p>
              Once published, a task&apos;s criteria and variants are fixed. To
              change them you would create a new task.
            </p>
            <ul>
              {chosen.map((b) => (
                <li key={b.id}>
                  <input type="hidden" name="briefId" value={b.id} />
                  <strong>{b.title}</strong>
                  <span className={ui.hint}> · {b.course}</span>
                </li>
              ))}
            </ul>
            <DialogActions>
              <button
                type="button"
                className={ui.secondary}
                onClick={() => setConfirming(false)}
              >
                Cancel
              </button>
              <SubmitButton type="submit" className={ui.button}>
                {label}
              </SubmitButton>
            </DialogActions>
          </form>
        </Dialog>
      ) : null}
    </>
  );
}

/** One course: a folded block whose heading carries the counts, then its table. */
function CourseBlock({
  group,
  defaultOpen,
  selected,
  onToggle,
  onToggleMany,
}: {
  group: BriefGroup<BriefRow>;
  defaultOpen: boolean;
  selected: Set<string>;
  onToggle: (id: string, on: boolean) => void;
  onToggleMany: (ids: string[], on: boolean) => void;
}) {
  const headerRef = useRef<HTMLInputElement>(null);
  const baseId = useId();
  const ready = group.rows.filter(isReady);
  const ticked = ready.filter((r) => selected.has(r.id)).length;
  const all = ready.length > 0 && ticked === ready.length;

  useEffect(() => {
    if (headerRef.current) {
      headerRef.current.indeterminate = ticked > 0 && !all;
    }
  }, [ticked, all]);

  const parts = [
    plural(group.rows.length, "task", "tasks"),
    group.ready > 0 ? `${group.ready} ready to publish` : null,
    group.published > 0 ? `${group.published} published` : null,
    ticked > 0 ? `${ticked} ticked` : null,
  ].filter(Boolean);

  return (
    <details
      className={clsx(styles.doneBlock, styles.panel)}
      // Nothing is remembered: a lone course opens itself, several stay folded until opened.
      open={defaultOpen || undefined}
      style={{ marginTop: "var(--space-4)" }}
    >
      <summary className={styles.doneSummary}>
        <h2 className={clsx(ui.h2, styles.doneTitle)}>{group.course}</h2>
        <span className={ui.hint}>{parts.join(" · ")}</span>
      </summary>
      <div className={ui.tableWrap}>
        <table className={ui.table}>
          <caption className={ui.srOnly}>{group.course}: practical tasks</caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: "1%" }}>
                <input
                  ref={headerRef}
                  type="checkbox"
                  aria-label={`Select all drafts in ${group.course} that are ready to publish`}
                  checked={all}
                  disabled={ready.length === 0}
                  onChange={(e) =>
                    onToggleMany(
                      ready.map((r) => r.id),
                      e.target.checked,
                    )
                  }
                  style={{ width: 24, height: 24, margin: 0 }}
                />
              </th>
              <th scope="col">Task</th>
              <th scope="col">Module</th>
              <th scope="col">Assessed by</th>
              <th scope="col">Criteria</th>
              <th scope="col">Variants</th>
              <th scope="col">Attempts</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {group.rows.map((b) => {
              const cbId = `${baseId}-${b.id}`;
              return (
                <tr key={b.id}>
                  <td>
                    {b.published ? null : b.blocker ? (
                      <span title={b.blocker}>
                        <span className={ui.srOnly}>
                          Can&apos;t be published yet: {b.blocker}
                        </span>
                      </span>
                    ) : (
                      <input
                        id={cbId}
                        type="checkbox"
                        aria-label={`Select ${b.title}`}
                        checked={selected.has(b.id)}
                        onChange={(e) => onToggle(b.id, e.target.checked)}
                        style={{ width: 24, height: 24, margin: 0 }}
                      />
                    )}
                  </td>
                  <td>
                    <Link href={`/admin/practical/${b.id}`}>{b.title}</Link>
                  </td>
                  <td>{b.module}</td>
                  <td>
                    {b.mode === "observed"
                      ? "Observation on the day"
                      : "Evidence submission"}
                  </td>
                  <td>{b.criteria}</td>
                  <td>{b.variants}</td>
                  <td>{b.maxAttempts}</td>
                  <td className={b.published ? ui.statusOk : undefined}>
                    {b.published ? (
                      "Published"
                    ) : (
                      <>
                        Draft
                        {b.blocker ? (
                          <span
                            className={ui.hint}
                            style={{ display: "block" }}
                          >
                            {b.blocker}
                          </span>
                        ) : null}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
