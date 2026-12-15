import { addDays } from "./intake";

/**
 * Weekly pacing guide for a monthly group (ADR-025, design.md §14
 * 2026-12-15): the course's lessons spread evenly over the group's weeks, so a
 * learner can see whether they are on track. Pure; dates are "YYYY-MM-DD".
 */
export type PacingWeek = {
  week: number;
  from: string;
  to: string;
  /** Lesson numbers (1-based) to finish this week; empty when first > last. */
  first: number;
  last: number;
};

export function pacingPlan(totalLessons: number, startsOn: string, endsOn: string): PacingWeek[] {
  const days = Math.round((Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${startsOn}T00:00:00Z`)) / 86_400_000) + 1;
  const weeks = Math.max(1, Math.ceil(days / 7));
  const plan: PacingWeek[] = [];
  let done = 0;
  for (let w = 1; w <= weeks; w++) {
    const target = Math.round((totalLessons * w) / weeks);
    const from = addDays(startsOn, (w - 1) * 7);
    const to = w === weeks ? endsOn : addDays(from, 6);
    plan.push({ week: w, from, to, first: done + 1, last: target });
    done = target;
  }
  return plan;
}

export type PacingStatus = { week: PacingWeek; weeks: number; onTrack: boolean; expectedByNow: number };

/** This week's slice, and whether the learner has finished what earlier weeks asked for. */
export function pacingStatus(plan: PacingWeek[], today: string, lessonsDone: number): PacingStatus | null {
  const week = plan.find((w) => today >= w.from && today <= w.to);
  if (!week) return null;
  const expectedByNow = week.first - 1;
  return { week, weeks: plan.length, onTrack: lessonsDone >= expectedByNow, expectedByNow };
}
