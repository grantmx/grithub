import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { qualificationTopics, qualifications, topics } from "db";
import { formatPrice } from "@/lib/courseOffer";
import { type FeedGroup, publicCourseFeed } from "@/lib/publicCourses";
import { listCatalogue } from "@/lib/server/catalogue";
import { createTestDb, makeCtx, type TestDb } from "./helpers";

const course = (
  id: string,
  extra: Partial<FeedGroup["courses"][number]> = {},
): FeedGroup["courses"][number] => ({
  id,
  title: `Course ${id}`,
  summary: "A fake summary",
  kind: "short_course",
  nqfLevel: null,
  priceCents: null,
  priceNote: null,
  createdAt: new Date("2026-12-01T08:00:00Z"),
  credits: null,
  durationDays: null,
  studyMinutes: 0,
  cover: null,
  ...extra,
});

describe("public course feed (2026-12-16)", () => {
  it("lists each course once, with every topic it is in, in catalogue order", () => {
    const both = course("b");
    const feed = publicCourseFeed(
      [
        { topic: { name: "Coding" }, courses: [course("a"), both] },
        { topic: { name: "Design" }, courses: [both] },
        { topic: null, courses: [course("c")] },
      ],
      "https://learn.example.test",
    );
    expect(feed.courses.map((c) => [c.id, c.topics])).toEqual([
      ["a", ["Coding"]],
      ["b", ["Coding", "Design"]],
      ["c", []],
    ]);
  });

  it("gives absolute course and cover URLs and the price line the course page shows", () => {
    const [free, paid, accredited, noPrice] = publicCourseFeed(
      [
        {
          topic: null,
          courses: [
            course("f", { cover: { alt: "A laptop", version: "abc123" } }),
            course("p", { priceCents: 45_000 }),
            course("q", { kind: "accredited", nqfLevel: 5, priceCents: 1_800_000, priceNote: "SETA funding" }),
            course("n", { kind: "accredited", nqfLevel: 4 }),
          ],
        },
      ],
      "https://learn.example.test/",
    ).courses;
    expect(free).toMatchObject({
      url: "https://learn.example.test/learn/courses/f",
      coverUrl: "https://learn.example.test/learn/courses/f/cover?v=abc123",
      coverAlt: "A laptop",
      priceLabel: "Free",
      createdAt: "2026-12-01T08:00:00.000Z",
    });
    expect(paid).toMatchObject({ priceLabel: "R450", coverUrl: null, coverAlt: null });
    expect(accredited).toMatchObject({ priceLabel: `From ${formatPrice(1_800_000)}`, nqfLevel: 5 });
    expect(noPrice!.priceLabel).toBeNull();
  });

  it("carries course facts only: no learner or interest fields", () => {
    const [c] = publicCourseFeed([{ topic: null, courses: [course("x")] }], "https://l.test").courses;
    expect(Object.keys(c!).sort()).toEqual(
      ["coverAlt", "coverUrl", "createdAt", "credits", "durationDays", "id", "kind", "nqfLevel", "priceLabel", "studyMinutes", "summary", "title", "topics", "url"],
    );
  });
});

describe("public course feed from the database", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  afterAll(async () => {
    await t?.teardown();
  });

  it("lists published courses only, never drafts or archived ones", async () => {
    const stamp = Date.now();
    const [topic] = await t.db.insert(topics).values({ name: `PF topic ${stamp}`, sortOrder: 5 }).returning();
    const make = async (title: string, status: "draft" | "active", archived = false) => {
      const [q] = await t.db
        .insert(qualifications)
        .values({
          curriculumCode: `PF-${title}-${stamp}`,
          title: `PF ${title}`,
          nqfLevel: 5,
          credits: 8,
          durationDays: 60,
          status,
          archivedAt: archived ? new Date() : null,
        })
        .returning();
      await t.db.insert(qualificationTopics).values({ qualificationId: q!.id, topicId: topic!.id });
      return q!;
    };
    const live = await make("Live", "active");
    await make("Draft", "draft");
    await make("Archived", "active", true);

    const ctx = makeCtx(t.db);
    const feed = publicCourseFeed(await listCatalogue(ctx, null), ctx.config.appUrl);
    const mine = feed.courses.filter((c) => c.title.startsWith("PF "));
    expect(mine.map((c) => c.id)).toEqual([live.id]);
    expect(mine[0]).toMatchObject({ credits: 8, durationDays: 60, studyMinutes: 0 });
    expect(mine[0]!.topics).toEqual([`PF topic ${stamp}`]);
  });
});
