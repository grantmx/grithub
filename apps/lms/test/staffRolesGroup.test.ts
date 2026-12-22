import { describe, expect, it } from "vitest";
import { groupGrantsByRole, type RoleGrantInput } from "@/lib/staffRoles";

// Pure grouping for the Staff roles column and modal. All data is fake.

const g = (over: Partial<RoleGrantInput> & Pick<RoleGrantInput, "id" | "role">): RoleGrantInput => ({
  cohortId: null,
  cohortName: null,
  courseTitle: null,
  cohortStartsOn: null,
  expiresAt: null,
  ...over,
});

describe("groupGrantsByRole", () => {
  it("groups by role, courses A–Z, cohorts newest start first, with counts", () => {
    const s = groupGrantsByRole([
      g({ id: "1", role: "facilitator", cohortId: "a", cohortName: "Jan 2027", courseTitle: "Web Dev", cohortStartsOn: "2027-01-04" }),
      g({ id: "2", role: "facilitator", cohortId: "b", cohortName: "Feb 2027", courseTitle: "Web Dev", cohortStartsOn: "2027-02-01" }),
      g({ id: "3", role: "facilitator", cohortId: "c", cohortName: "Feb 2027", courseTitle: "Data Skills", cohortStartsOn: "2027-02-01" }),
      g({ id: "4", role: "assessor", cohortId: "a", cohortName: "Jan 2027", courseTitle: "Web Dev", cohortStartsOn: "2027-01-04" }),
    ]);
    expect(s.map((x) => x.chip)).toEqual(["Facilitator · 3", "Assessor · 1"]);
    const fac = s[0]!;
    expect(fac.courses.map((c) => c.title)).toEqual(["Data Skills", "Web Dev"]);
    expect(fac.courses[1]!.cohorts.map((k) => k.name)).toEqual(["Feb 2027", "Jan 2027"]);
  });

  it("shows all-cohorts grants, plus the named count, and global roles without a count", () => {
    const s = groupGrantsByRole([
      g({ id: "1", role: "moderator" }),
      g({ id: "2", role: "moderator", cohortId: "a", cohortName: "Jan 2027", courseTitle: "Web Dev", cohortStartsOn: "2027-01-04" }),
      g({ id: "3", role: "facilitator" }),
      g({ id: "4", role: "sdp_admin" }),
      g({ id: "5", role: "super_admin" }),
    ]);
    expect(s.map((x) => x.chip)).toEqual([
      "Super admin",
      "SDP admin",
      "Facilitator · All cohorts",
      "Moderator · All cohorts + 1",
    ]);
  });

  it("marks an expired evaluator and shows an unexpired one's last day", () => {
    const s = groupGrantsByRole([g({ id: "1", role: "external_evaluator", expiresAt: "2026-12-12", expired: true })]);
    expect(s[0]!.chip).toBe("External evaluator · expired");
    const t = groupGrantsByRole([g({ id: "1", role: "external_evaluator", expiresAt: "2027-03-01" })]);
    expect(t[0]!.detail).toMatch(/^Until 0?1 Mar 2027$/);
  });

  it("returns nothing for no grants", () => {
    expect(groupGrantsByRole([])).toEqual([]);
  });
});
