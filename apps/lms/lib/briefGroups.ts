/**
 * Admin → Practical tasks: filtering and grouping the task list by course
 * (design.md §14, 2026-12-21). Pure functions so the rules are tested without a browser.
 */

export type BriefFilterRow = {
  id: string;
  course: string;
  published: boolean;
  /** Why a draft can't be published yet; null when it is ready. */
  blocker: string | null;
};

export type StatusFilter = "drafts" | "ready" | "published" | "all";

export const STATUS_FILTERS: readonly StatusFilter[] = ["drafts", "ready", "published", "all"];

/** What the page shows before anyone touches a filter: the drafts, since those are the rows that need action. */
export const DEFAULT_STATUS: StatusFilter = "drafts";

export function isReady(r: BriefFilterRow): boolean {
  return !r.published && !r.blocker;
}

export function matchesStatus(r: BriefFilterRow, status: StatusFilter): boolean {
  switch (status) {
    case "drafts":
      return !r.published;
    case "ready":
      return isReady(r);
    case "published":
      return r.published;
    default:
      return true;
  }
}

/** Rows matching both filters; `course` is a course title, or "" for every course. */
export function filterBriefs<T extends BriefFilterRow>(rows: T[], status: StatusFilter, course: string): T[] {
  return rows.filter((r) => matchesStatus(r, status) && (course === "" || r.course === course));
}

export type BriefGroup<T> = {
  course: string;
  rows: T[];
  ready: number;
  drafts: number;
  published: number;
};

/** Groups rows by course, keeping the order the rows arrive in (the server sorts by course, module, title). */
export function groupByCourse<T extends BriefFilterRow>(rows: T[]): BriefGroup<T>[] {
  const groups = new Map<string, BriefGroup<T>>();
  for (const r of rows) {
    let g = groups.get(r.course);
    if (!g) {
      g = { course: r.course, rows: [], ready: 0, drafts: 0, published: 0 };
      groups.set(r.course, g);
    }
    g.rows.push(r);
    if (r.published) g.published += 1;
    else g.drafts += 1;
    if (isReady(r)) g.ready += 1;
  }
  return [...groups.values()];
}

/** Distinct course titles, in the order they first appear. */
export function courseOptions(rows: BriefFilterRow[]): string[] {
  return [...new Set(rows.map((r) => r.course))];
}
