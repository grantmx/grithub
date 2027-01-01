/**
 * The cohort dropdown on Admin → People (design.md §14, 2027-01-01): which
 * cohort the page opens on, and the list grouped by course.
 */

type Dated = { startsOn: string; endsOn: string | null };

/**
 * The cohort that started most recently and is still running; else the next
 * to start; else the one that started last. Cohorts tied on the start date
 * keep the order they arrive in, so pass a stably ordered list.
 * `today` is the SAST date (YYYY-MM-DD).
 */
export function defaultCohort<T extends Dated>(cohorts: readonly T[], today: string): T | undefined {
  const newestFirst = [...cohorts].sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  const running = newestFirst.find((c) => c.startsOn <= today && (c.endsOn === null || c.endsOn >= today));
  if (running) return running;
  const upcoming = cohorts.filter((c) => c.startsOn > today).sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  return upcoming[0] ?? newestFirst[0];
}

/** One group per course, courses A to Z, each course's cohorts oldest first. */
export function cohortsByCourse<T extends Dated & { qualificationTitle: string }>(
  cohorts: readonly T[],
): { course: string; cohorts: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const c of cohorts) {
    const group = groups.get(c.qualificationTitle);
    if (group) group.push(c);
    else groups.set(c.qualificationTitle, [c]);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([course, list]) => ({ course, cohorts: list.sort((a, b) => a.startsOn.localeCompare(b.startsOn)) }));
}
