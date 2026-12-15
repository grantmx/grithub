"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { type GroupRow, loadReviewGroups } from "@/app/staff/content-review/group-actions";
import { Alert } from "@/components/Alert";
import ui from "@/components/ui.module.css";
import { moduleName } from "@/lib/moduleLabel";
import styles from "./review.module.css";
import clsx from "clsx";

const KIND = { section: "Lesson", topic: "Assessment questions", brief: "Practical brief" } as const;

type State = { status: "closed" } | { status: "loading" } | { status: "ready"; rows: GroupRow[] } | { status: "error"; message: string };

/**
 * A module's (or short course's) table of lessons, topics and briefs on the
 * Content review list. It starts closed and its rows are fetched the first
 * time it is opened (design.md §14, 2026-12-09).
 */
export function ReviewGroupsTable({
  moduleIds,
  summary,
  caption,
  variant,
  stage,
  asSuffix = "",
  showAll = false,
}: {
  moduleIds: string[];
  summary: string;
  caption: string;
  variant: "module" | "course";
  /** The reviewer's stage: only pages waiting for it are listed. null = read-only, everything. */
  stage: "assessor" | "moderator" | null;
  /** "?as=moderator" for people who review at both stages. */
  asSuffix?: string;
  /** "All" on Content review: every row, not only those waiting for the reviewer (design.md §14, 2026-12-15). */
  showAll?: boolean;
}) {
  const [state, setState] = useState<State>({ status: "closed" });
  const [, startTransition] = useTransition();

  function load() {
    setState({ status: "loading" });
    startTransition(async () => {
      try {
        const r = await loadReviewGroups(moduleIds);
        setState("error" in r ? { status: "error", message: r.error } : { status: "ready", rows: r.rows });
      } catch {
        setState({ status: "error", message: "The list could not be loaded. Check your connection and try again." });
      }
    });
  }

  return (
    <details
      className={styles.doneBlock}
      onToggle={(e) => {
        if (e.currentTarget.open && state.status === "closed") load();
      }}
    >
      <summary className={styles.doneSummary}>{summary}</summary>
      {state.status === "loading" ? (
        <p className={ui.hint} role="status">
          Loading…
        </p>
      ) : null}
      {state.status === "error" ? (
        <div className={ui.stack}>
          <Alert role="alert" tone="error">
            {state.message}
          </Alert>
          <div>
            <button type="button" className={ui.secondary} onClick={load}>
              Try again
            </button>
          </div>
        </div>
      ) : null}
      {state.status === "ready" ? <Rows rows={state.rows} caption={caption} variant={variant} stage={stage} asSuffix={asSuffix} showAll={showAll} /> : null}
    </details>
  );
}

function Rows({
  rows,
  caption,
  variant,
  stage,
  asSuffix,
  showAll,
}: {
  rows: GroupRow[];
  caption: string;
  variant: "module" | "course";
  stage: "assessor" | "moderator" | null;
  asSuffix: string;
  showAll: boolean;
}) {
  if (variant === "course") {
    return (
      <div className={ui.tableWrap}>
        <table className={clsx(ui.table, styles.groupTable)}>
          <caption className={ui.srOnly}>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">Read</th>
              <th scope="col">Kind</th>
              <th scope="col">Approved</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <tr key={g.href}>
                <td>
                  <Link href={g.href}>{g.kind === "topic" ? g.moduleTitle : g.title}</Link>
                  <div className={ui.hint}>{g.kind === "topic" ? moduleName(g.moduleCode) : g.ref}</div>
                </td>
                <td>{g.kind === "topic" ? "Final exam questions" : "Lesson"}</td>
                <td>
                  {g.counts.approved} of {g.counts.total}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  const mineOf = (g: GroupRow) => (stage === "assessor" ? g.counts.waitingAssessor : stage === "moderator" ? g.counts.waitingModerator : 0);
  // Reviewers see only what waits for their stage, unless they chose All; read-only viewers see everything.
  const shown = stage && !showAll ? rows.filter((g) => mineOf(g) > 0) : rows;
  if (shown.length === 0) return <p className={ui.muted}>Nothing in this module is waiting for you.</p>;
  return (
    <div className={ui.tableWrap}>
      <table className={clsx(ui.table, styles.groupTable)}>
        <caption className={ui.srOnly}>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Review</th>
            <th scope="col">Kind</th>
            <th scope="col">Approved</th>
            <th scope="col">Sent back</th>
            {stage ? <th scope="col">Waiting for you</th> : null}
          </tr>
        </thead>
        <tbody>
          {shown.map((g) => (
            <tr key={g.href}>
              <td>
                <Link href={`${g.href}${asSuffix}`}>{g.kind === "topic" ? g.ref : g.title}</Link>
                {g.kind === "section" ? <div className={ui.hint}>{g.ref}</div> : null}
              </td>
              <td>{KIND[g.kind]}</td>
              <td>
                {g.counts.approved} of {g.counts.total}
              </td>
              <td>{g.counts.sentBack || ""}</td>
              {stage ? <td>{mineOf(g) ? <strong>{mineOf(g)}</strong> : "–"}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
