import { describe, expect, it } from "vitest";
import {
  deferralClosesOn,
  groupCap,
  groupDays,
  groupEndsOn,
  groupName,
  groupPhase,
  nextStartAfter,
  nextStartOn,
  sastToday,
  startDateFor,
  startsFrom,
} from "@/lib/intake";

/** Monthly groups date rules (ADR-025, design.md §14 2026-12-15). */
describe("monthly group dates", () => {
  it("starts on the 1st Monday of each month", () => {
    expect(startsFrom("2027-02-01", 5)).toEqual(["2027-02-01", "2027-03-01", "2027-04-05", "2027-05-03", "2027-06-07"]);
    expect(startDateFor(2027, 1)).toBe("2027-01-04"); // the rule itself is unchanged
  });

  it("never starts a group before the first intake (Feb 2027)", () => {
    expect(startsFrom("2026-12-23", 3)).toEqual(["2027-02-01", "2027-03-01", "2027-04-05"]);
    expect(nextStartOn("2026-12-23")).toBe("2027-02-01");
    expect(nextStartAfter("2026-12-23")).toBe("2027-02-01");
  });

  it("moves to the next working day when the 1st Monday is a public holiday", () => {
    expect(startDateFor(2028, 5)).toBe("2028-05-02"); // Mon 1 May 2028 is Workers' Day
    expect(startDateFor(2021, 4)).toBe("2021-04-06"); // Mon 5 Apr 2021 is Family Day
  });

  it("joins the next start; the start day itself counts", () => {
    expect(nextStartOn("2027-01-14")).toBe("2027-02-01");
    expect(nextStartOn("2027-02-01")).toBe("2027-02-01");
    expect(nextStartOn("2027-12-07")).toBe("2028-01-03");
  });

  it("starts the next bundle course strictly after finishing (finish 10 Apr → May)", () => {
    expect(nextStartAfter("2027-04-10")).toBe("2027-05-03");
    expect(nextStartAfter("2027-05-03")).toBe("2027-06-07");
  });

  it("runs duration_days calendar days; short courses default to 30", () => {
    expect(groupEndsOn("2027-02-01", 10)).toBe("2027-02-10");
    expect(groupEndsOn("2027-02-01", groupDays(null))).toBe("2027-03-02");
    expect(groupEndsOn("2027-02-01", 75)).toBe("2027-04-16");
  });

  it("names groups by month, caps 20 per facilitator, and allows deferral for 14 days", () => {
    expect(groupName("2027-02-01")).toMatch(/^Feb\.? 2027$/);
    expect(groupCap(1)).toBe(20);
    expect(groupCap(2)).toBe(40);
    expect(deferralClosesOn("2027-02-01")).toBe("2027-02-15");
  });

  it("knows where a group is", () => {
    expect(groupPhase("2027-01-20", "2027-02-01", "2027-03-02")).toBe("waiting");
    expect(groupPhase("2027-02-01", "2027-02-01", "2027-03-02")).toBe("open");
    expect(groupPhase("2027-03-02", "2027-02-01", "2027-03-02")).toBe("open");
    expect(groupPhase("2027-03-03", "2027-02-01", "2027-03-02")).toBe("closed");
  });

  it("uses South African dates", () => {
    expect(sastToday(new Date("2027-01-31T22:30:00Z"))).toBe("2027-02-01");
  });
});
