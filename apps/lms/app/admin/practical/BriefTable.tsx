"use client";

import Link from "next/link";
import { useId, useMemo, useRef, useEffect, useState } from "react";
import { Dialog, DialogActions } from "@/components/Dialog";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";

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

/**
 * Admin → Practical tasks (design.md §14, 2026-12-21): a Course column, and a
 * checkbox on every draft that is ready to publish. Ticking one shows
 * "Publish n tasks" at the right of the heading; it opens a dialog listing the
 * tasks before anything is published.
 */
export function BriefTable({
  rows,
  publishAction,
}: {
  rows: BriefRow[];
  publishAction: (form: FormData) => Promise<void>;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const headerRef = useRef<HTMLInputElement>(null);
  const baseId = useId();

  const ready = useMemo(
    () => rows.filter((r) => !r.published && !r.blocker),
    [rows],
  );
  const chosen = ready.filter((r) => selected.has(r.id));
  const all = ready.length > 0 && chosen.length === ready.length;

  useEffect(() => {
    if (headerRef.current) {
      headerRef.current.indeterminate = chosen.length > 0 && !all;
    }
  }, [chosen.length, all]);

  function toggle(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  const count = chosen.length;
  const label = `Publish ${count} ${count === 1 ? "task" : "tasks"}`;

  return (
    <>
      <div className={ui.spread}>
        <h1 className={ui.h1} style={{ margin: 0 }}>
          Practical tasks
        </h1>
        {count > 0 ? (
          <button
            type="button"
            className={ui.button}
            onClick={() => setConfirming(true)}
          >
            {label}
          </button>
        ) : null}
      </div>
      <p className={ui.hint} aria-live="polite">
        {ready.length === 0
          ? "No drafts are ready to publish."
          : `${ready.length} ${ready.length === 1 ? "draft is" : "drafts are"} ready to publish (approved, with criteria and variants). Tick them to publish together.`}
      </p>
      <div className={ui.tableWrap}>
        <table className={ui.table}>
          <thead>
            <tr>
              <th scope="col" style={{ width: "1%" }}>
                <input
                  ref={headerRef}
                  type="checkbox"
                  aria-label="Select all drafts that are ready to publish"
                  checked={all}
                  disabled={ready.length === 0}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? new Set(ready.map((r) => r.id))
                        : new Set(),
                    )
                  }
                  style={{ width: 24, height: 24, margin: 0 }}
                />
              </th>
              <th scope="col">Task</th>
              <th scope="col">Course</th>
              <th scope="col">Module</th>
              <th scope="col">Assessed by</th>
              <th scope="col">Criteria</th>
              <th scope="col">Variants</th>
              <th scope="col">Attempts</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => {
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
                        onChange={(e) => toggle(b.id, e.target.checked)}
                        style={{ width: 24, height: 24, margin: 0 }}
                      />
                    )}
                  </td>
                  <td>
                    <Link href={`/admin/practical/${b.id}`}>{b.title}</Link>
                  </td>
                  <td>{b.course}</td>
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
                      "✓ Published"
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
