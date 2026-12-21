import { describe, expect, it } from "vitest";
import {
  DEFAULT_STATUS,
  courseOptions,
  filterBriefs,
  groupByCourse,
  type BriefFilterRow,
} from "@/lib/briefGroups";

const rows: BriefFilterRow[] = [
  { id: "1", course: "JavaScript Programmer", published: true, blocker: null },
  { id: "2", course: "JavaScript Programmer", published: false, blocker: null },
  { id: "3", course: "JavaScript Programmer", published: false, blocker: "Needs assessor and moderator approval" },
  { id: "4", course: "Web Developer", published: false, blocker: null },
  { id: "5", course: "Web Developer", published: true, blocker: null },
];

describe("practical task filters", () => {
  it("opens on drafts, the rows that need action", () => {
    expect(DEFAULT_STATUS).toBe("drafts");
    expect(filterBriefs(rows, "drafts", "").map((r) => r.id)).toEqual(["2", "3", "4"]);
  });

  it("ready means a draft with no blocker", () => {
    expect(filterBriefs(rows, "ready", "").map((r) => r.id)).toEqual(["2", "4"]);
  });

  it("published and all", () => {
    expect(filterBriefs(rows, "published", "").map((r) => r.id)).toEqual(["1", "5"]);
    expect(filterBriefs(rows, "all", "")).toHaveLength(5);
  });

  it("narrows to one course", () => {
    expect(filterBriefs(rows, "all", "Web Developer").map((r) => r.id)).toEqual(["4", "5"]);
    expect(filterBriefs(rows, "ready", "Web Developer").map((r) => r.id)).toEqual(["4"]);
    expect(filterBriefs(rows, "all", "Unknown course")).toEqual([]);
  });
});

describe("practical task grouping", () => {
  it("groups by course in arrival order with counts", () => {
    const groups = groupByCourse(rows);
    expect(groups.map((g) => g.course)).toEqual(["JavaScript Programmer", "Web Developer"]);
    expect(groups[0]).toMatchObject({ ready: 1, drafts: 2, published: 1 });
    expect(groups[1]).toMatchObject({ ready: 1, drafts: 1, published: 1 });
    expect(groups[0]!.rows.map((r) => r.id)).toEqual(["1", "2", "3"]);
  });

  it("gives no groups for no rows", () => {
    expect(groupByCourse([])).toEqual([]);
  });

  it("lists each course once for the course filter", () => {
    expect(courseOptions(rows)).toEqual(["JavaScript Programmer", "Web Developer"]);
  });
});
