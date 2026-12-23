import { isWorkingDate } from "./workingTime";

/**
 * Monthly groups for paid courses (ADR-025). Pure date rules, all dates as
 * "YYYY-MM-DD" in South African time:
 * - a group starts on the 1st Monday of each month, or the next working day
 *   when that Monday is a public holiday;
 * - a buyer joins the next start (the start day itself counts);
 * - a group runs duration_days calendar days, so it ends on start + days − 1;
 * - a learner may defer to a later group until 14 days after their start;
 * - each facilitator takes at most 20 learners in a group;
 * - no group starts before FIRST_START_ON (the first intake is Feb 2027).
 */

/** Short courses have no Skills Programme duration; their groups run 30 days. */
export const DEFAULT_SHORT_COURSE_DAYS = 30;
/** Lecturer/learner ratio 1:20 (maximum). */
export const LEARNERS_PER_FACILITATOR = 20;
/** Self-serve deferral is open until this many days after the start. */
export const DEFERRAL_DAYS = 14;
/** How many months of groups the nightly job keeps ready. */
export const MONTHS_AHEAD = 2;
/** The earliest a monthly group may start: all courses begin in Feb 2027, not Jan. Remove once past. */
export const FIRST_START_ON = "2027-02-01";

const pad = (n: number) => String(n).padStart(2, "0");
const toDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const fromDate = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(ymd: string, days: number): string {
  const d = toDate(ymd);
  d.setUTCDate(d.getUTCDate() + days);
  return fromDate(d);
}

/** Today's date in South Africa (UTC+2, no daylight saving). */
export function sastToday(now: Date): string {
  return fromDate(new Date(now.getTime() + 2 * 3_600_000));
}

/** The start date of the month's group: 1st Monday, or the next working day after a holiday. */
export function startDateFor(year: number, month: number): string {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const toMonday = (8 - first.getUTCDay()) % 7; // getUTCDay: 0 Sunday … 1 Monday
  let day = `${year}-${pad(month)}-${pad(1 + toMonday)}`;
  while (!isWorkingDate(day)) day = addDays(day, 1);
  return day;
}

/** Start dates on or after `from` (and never before FIRST_START_ON), in order. */
export function startsFrom(requestedFrom: string, count: number): string[] {
  const from = requestedFrom < FIRST_START_ON ? FIRST_START_ON : requestedFrom;
  const out: string[] = [];
  let year = Number(from.slice(0, 4));
  let month = Number(from.slice(5, 7));
  while (out.length < count) {
    const start = startDateFor(year, month);
    if (start >= from) out.push(start);
    month++;
    if (month > 12) {
      month = 1;
      year++;
    }
  }
  return out;
}

/** The next start on or after `date` (buying on a start day joins that day's group). */
export const nextStartOn = (date: string) => startsFrom(date, 1)[0]!;

/** The next start strictly after `date` (e.g. the next bundle course after finishing one). */
export const nextStartAfter = (date: string) => nextStartOn(addDays(date, 1));

/** The last day of a group: start + days − 1 (calendar days). */
export function groupEndsOn(startsOn: string, durationDays: number): string {
  return addDays(startsOn, Math.max(1, durationDays) - 1);
}

/** The group's length for a course: its duration_days, or 30 for a short course without one. */
export function groupDays(durationDays: number | null): number {
  return durationDays ?? DEFAULT_SHORT_COURSE_DAYS;
}

/** "2027-02-01" → "Feb 2027": the group's name (unique per course). */
export function groupName(startsOn: string): string {
  return new Intl.DateTimeFormat("en-ZA", { month: "short", year: "numeric", timeZone: "UTC" }).format(toDate(startsOn));
}

/** Learners a group can take: 20 per facilitator. */
export const groupCap = (facilitators: number) => facilitators * LEARNERS_PER_FACILITATOR;

/** The last day a learner may defer themselves. */
export const deferralClosesOn = (startsOn: string) => addDays(startsOn, DEFERRAL_DAYS);

export type GroupPhase = "waiting" | "open" | "closed";

/** Where a learner's group is on `today`. */
export function groupPhase(today: string, startsOn: string, endsOn: string | null): GroupPhase {
  if (today < startsOn) return "waiting";
  if (endsOn !== null && today > endsOn) return "closed";
  return "open";
}

const longFmt = new Intl.DateTimeFormat("en-ZA", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** "2027-02-01" → "Mon 1 Feb 2027" (for start and close dates shown to people). */
export const formatGroupDate = (ymd: string) => longFmt.format(toDate(ymd)).replace(/,/g, "");

/** "Next start: Mon 1 Feb 2027", or "Feb 2027 is full · next start: Mon 1 Mar 2027". */
export function nextStartText(next: { startsOn: string; fullStartsOn: string | null }): string {
  const start = `next start: ${formatGroupDate(next.startsOn)}`;
  return next.fullStartsOn ? `${groupName(next.fullStartsOn)} is full · ${start}` : `N${start.slice(1)}`;
}
