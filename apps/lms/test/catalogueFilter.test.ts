import { describe, expect, it } from "vitest";
import {
  OTHER_TOPIC,
  catalogueTopics,
  filterCatalogue,
  uniqueCourses,
  interestedCourses,
  newestCourses,
  type CatalogueCourse,
  type CatalogueGroup,
} from "@/lib/server/catalogue";

// Pure helpers behind Learn's topic chips and search, and Home's Featured row
// and Interested tab (design.md §14, 2026-12-03). No database needed.

const course = (
  id: string,
  title: string,
  opts: Partial<CatalogueCourse> = {},
): CatalogueCourse => ({
  id,
  title,
  nqfLevel: 5,
  kind: "accredited",
  summary: null,
  interested: false,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  cover: null,
  priceCents: null,
  priceNote: null,
  credits: null,
  durationDays: null,
  studyMinutes: 0,
  ...opts,
});

const groups: CatalogueGroup[] = [
  {
    topic: { id: "t-digital", name: "Digital skills" },
    courses: [
      course("c1", "Cybersecurity Analyst", {
        summary: "Protect networks and data.",
        createdAt: new Date("2026-03-01T00:00:00Z"),
        interested: true,
      }),
      course("c2", "Software Developer", {
        createdAt: new Date("2026-05-01T00:00:00Z"),
      }),
    ],
  },
  {
    topic: { id: "t-business", name: "Business" },
    courses: [
      course("c3", "New Venture Creation", {
        summary: "Start a small business.",
        createdAt: new Date("2026-04-01T00:00:00Z"),
      }),
    ],
  },
  {
    topic: null,
    courses: [
      course("c4", "Workplace Readiness", {
        createdAt: new Date("2026-02-01T00:00:00Z"),
        interested: true,
      }),
      course("c5", "Office Basics", {
        createdAt: new Date("2026-05-01T00:00:00Z"),
      }),
    ],
  },
];

const ids = (gs: CatalogueGroup[]) =>
  gs.flatMap((g) => g.courses.map((c) => c.id));

describe("catalogueTopics", () => {
  it("lists each group in order, with Other courses as the 'other' value", () => {
    expect(catalogueTopics(groups)).toEqual([
      { value: "t-digital", name: "Digital skills" },
      { value: "t-business", name: "Business" },
      { value: OTHER_TOPIC, name: "Other courses" },
    ]);
  });
});

describe("uniqueCourses (Browse courses, 2026-12-13)", () => {
  it("lists a course with two topics once, at its first topic", () => {
    const twice: CatalogueGroup[] = [
      groups[0]!,
      { topic: { id: "t-business", name: "Business" }, courses: [groups[0]!.courses[1]!, groups[1]!.courses[0]!] },
      groups[2]!,
    ];
    expect(uniqueCourses(twice).map((c) => c.id)).toEqual(["c1", "c2", "c3", "c4", "c5"]);
  });
});

describe("filterCatalogue", () => {
  it("returns everything with no search or topic", () => {
    expect(ids(filterCatalogue(groups, {}))).toEqual([
      "c1",
      "c2",
      "c3",
      "c4",
      "c5",
    ]);
  });

  it("keeps one topic, including Other courses", () => {
    expect(ids(filterCatalogue(groups, { topic: "t-business" }))).toEqual([
      "c3",
    ]);
    expect(ids(filterCatalogue(groups, { topic: OTHER_TOPIC }))).toEqual([
      "c4",
      "c5",
    ]);
  });

  it("matches every search word in the title or description, any case", () => {
    expect(ids(filterCatalogue(groups, { q: "CYBER" }))).toEqual(["c1"]);
    expect(ids(filterCatalogue(groups, { q: "small business" }))).toEqual([
      "c3",
    ]);
    expect(ids(filterCatalogue(groups, { q: "  data   protect " }))).toEqual([
      "c1",
    ]);
    expect(ids(filterCatalogue(groups, { q: "cyber business" }))).toEqual([]);
  });

  it("combines search and topic, and drops empty groups", () => {
    const out = filterCatalogue(groups, { q: "office", topic: OTHER_TOPIC });
    expect(out).toHaveLength(1);
    expect(out[0]!.topic).toBeNull();
    expect(ids(out)).toEqual(["c5"]);
    expect(filterCatalogue(groups, { q: "office", topic: "t-digital" })).toEqual(
      [],
    );
  });
});

describe("newestCourses", () => {
  it("takes the newest across topics, ties by title, up to the limit", () => {
    expect(newestCourses(groups, 4).map((c) => c.id)).toEqual([
      "c5", // 2026-05-01, "Office Basics" before "Software Developer"
      "c2",
      "c3",
      "c1",
    ]);
    expect(newestCourses(groups, 10)).toHaveLength(5);
    expect(newestCourses([], 4)).toEqual([]);
  });
});

describe("interestedCourses", () => {
  it("lists the courses the learner is interested in", () => {
    expect(interestedCourses(groups).map((c) => c.id)).toEqual(["c1", "c4"]);
  });
});
