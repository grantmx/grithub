import { describe, expect, it } from "vitest";
import { cohortsByCourse, defaultCohort } from "@/lib/cohortPicker";

const c = (id: string, startsOn: string, endsOn: string | null, qualificationTitle = "Course A") => ({
  id,
  startsOn,
  endsOn,
  qualificationTitle,
});

describe("defaultCohort", () => {
  const ended = c("ended", "2026-01-05", "2026-06-30");
  const older = c("older", "2026-09-07", "2027-06-30");
  const current = c("current", "2026-12-07", "2027-03-31");
  const next = c("next", "2027-02-01", "2027-05-31");
  const later = c("later", "2027-03-01", "2027-06-30");

  it("opens on the most recently started cohort that is still running", () => {
    expect(defaultCohort([later, next, current, older, ended], "2027-01-01")?.id).toBe("current");
  });

  it("opens on the next cohort to start when none is running", () => {
    expect(defaultCohort([later, next, ended], "2027-01-01")?.id).toBe("next");
  });

  it("counts the first and last day, and a cohort with no end date, as running", () => {
    expect(defaultCohort([later, next], "2027-02-01")?.id).toBe("next");
    expect(defaultCohort([later, current], "2027-03-31")?.id).toBe("later");
    expect(defaultCohort([next, current], "2027-03-31")?.id).toBe("next");
    expect(defaultCohort([next, c("open", "2026-01-05", null)], "2027-01-01")?.id).toBe("open");
  });

  it("falls back to the latest start when every cohort has ended", () => {
    expect(defaultCohort([ended, c("oldest", "2025-01-06", "2025-06-30")], "2027-01-01")?.id).toBe("ended");
  });

  it("keeps the given order for cohorts that start on the same day", () => {
    const a = c("a", "2027-02-01", "2027-05-31");
    const b = c("b", "2027-02-01", "2027-05-31");
    expect(defaultCohort([a, b], "2027-01-01")?.id).toBe("a");
    expect(defaultCohort([a, b], "2027-02-15")?.id).toBe("a");
  });

  it("returns nothing when there are no cohorts", () => {
    expect(defaultCohort([], "2027-01-01")).toBeUndefined();
  });
});

describe("cohortsByCourse", () => {
  it("groups by course A to Z, oldest cohort first", () => {
    const groups = cohortsByCourse([
      c("b-mar", "2027-03-01", null, "Course B"),
      c("a-mar", "2027-03-01", null),
      c("b-feb", "2027-02-01", null, "Course B"),
      c("a-feb", "2027-02-01", null),
    ]);
    expect(groups.map((g) => [g.course, g.cohorts.map((x) => x.id)])).toEqual([
      ["Course A", ["a-feb", "a-mar"]],
      ["Course B", ["b-feb", "b-mar"]],
    ]);
  });
});
