import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  auditLog,
  cohorts,
  courseInterests,
  qualificationTopics,
  qualifications,
  syncOutbox,
  topics,
} from "db";
import { AccessDeniedError } from "@/lib/server/auth";
import {
  CatalogueError,
  deleteTopic,
  interestedCourses,
  listCatalogue,
  listCoursesForAdmin,
  listInterestedLearners,
  listTopics,
  newestCourses,
  reorderTopics,
  saveTopic,
  setCourseListing,
  setCoursePublished,
  setInterest,
  uniqueCourses,
} from "@/lib/server/catalogue";
import {
  actorFor,
  auditActions,
  createTestDb,
  makeCtx,
  makeUser,
  type TestDb,
} from "./helpers";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t?.teardown();
});

let n = 0;
async function makeCourse(opts: {
  title: string;
  status?: "draft" | "active" | "archived";
  topicId?: string | null;
  /** Several topics (design.md §14, 2026-12-06); `topicId` is shorthand for one. */
  topicIds?: string[];
  archived?: boolean;
}) {
  const topicIds = opts.topicIds ?? (opts.topicId ? [opts.topicId] : []);
  const [q] = await t.db
    .insert(qualifications)
    .values({
      curriculumCode: `CAT-${++n}-${Date.now()}`,
      title: opts.title,
      nqfLevel: 5,
      status: opts.status ?? "active",
      archivedAt: opts.archived ? new Date() : null,
    })
    .returning();
  if (topicIds.length > 0)
    await t.db
      .insert(qualificationTopics)
      .values(topicIds.map((topicId) => ({ qualificationId: q!.id, topicId })));
  return q!;
}

async function learner(cohortId?: string) {
  const user = await makeUser(t.db, { cohortId });
  const ctx = makeCtx(t.db);
  return { user, ctx, actor: (await actorFor(ctx, user.id)).actor };
}

async function admin() {
  const user = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
  const ctx = makeCtx(t.db);
  return { user, ctx, actor: (await actorFor(ctx, user.id)).actor };
}

/** Only the courses this test created (the DB is shared across tests). */
const mine = (
  groups: Awaited<ReturnType<typeof listCatalogue>>,
  prefix: string,
) =>
  groups
    .map((g) => ({
      topic: g.topic?.name ?? null,
      courses: g.courses
        .filter((c) => c.title.startsWith(prefix))
        .map((c) => c.title),
    }))
    .filter((g) => g.courses.length > 0);

describe("Learn page browse list", () => {
  it("lists published courses grouped by topic, Other courses last, leaving out enrolled ones", async () => {
    const [later] = await t.db
      .insert(topics)
      .values({ name: `B topic ${n}`, sortOrder: 2 })
      .returning();
    const [first] = await t.db
      .insert(topics)
      .values({ name: `Z topic ${n}`, sortOrder: 1 })
      .returning();
    await makeCourse({ title: "G1 Project Manager", topicId: later!.id });
    await makeCourse({ title: "G1 Coding", topicId: first!.id });
    await makeCourse({ title: "G1 Agriculture" });
    await makeCourse({
      title: "G1 Draft course",
      status: "draft",
      topicId: first!.id,
    });
    await makeCourse({ title: "G1 Archived course", archived: true });
    const enrolledIn = await makeCourse({
      title: "G1 Enrolled course",
      topicId: first!.id,
    });
    const [cohort] = await t.db
      .insert(cohorts)
      .values({
        qualificationId: enrolledIn.id,
        name: "G1 cohort",
        startsOn: "2030-01-01",
        endsOn: "2030-06-30",
      })
      .returning();
    const { ctx, actor } = await learner(cohort!.id);

    const groups = mine(await listCatalogue(ctx, actor), "G1 ");
    expect(groups).toEqual([
      { topic: first!.name, courses: ["G1 Coding"] },
      { topic: later!.name, courses: ["G1 Project Manager"] },
      { topic: null, courses: ["G1 Agriculture"] },
    ]);
    expect((await listCatalogue(ctx, actor)).at(-1)?.topic).toBeNull();
  });

  it("carries the cover alt text (only with a cover) and the price for the card (ADR-023)", async () => {
    const withCover = await makeCourse({ title: "G2 With cover" });
    await t.db
      .update(qualifications)
      .set({
        coverBlobKey: "course-covers/test.webp",
        coverAlt: "A microphone",
        priceCents: 45000,
      })
      .where(eq(qualifications.id, withCover.id));
    const plain = await makeCourse({ title: "G2 Plain" });
    // Alt text left behind without an image is not shown as a cover.
    await t.db
      .update(qualifications)
      .set({ coverAlt: "Stale alt" })
      .where(eq(qualifications.id, plain.id));
    const { ctx, actor } = await learner();

    const courses = (await listCatalogue(ctx, actor)).flatMap((g) => g.courses);
    expect(courses.find((c) => c.id === withCover.id)).toMatchObject({
      cover: { alt: "A microphone", version: "test" },
      priceCents: 45000,
    });
    expect(courses.find((c) => c.id === plain.id)).toMatchObject({
      cover: null,
      priceCents: null,
    });
  });

  it("signed out (public Browse): lists published courses, none marked interested", async () => {
    const course = await makeCourse({ title: "G3 Public" });
    const { ctx, actor } = await learner();
    await setInterest(ctx, actor, course.id, true);

    const listed = (await listCatalogue(ctx, null))
      .flatMap((g) => g.courses)
      .find((c) => c.id === course.id);
    expect(listed).toMatchObject({ title: "G3 Public", interested: false });
  });
});

describe("I'm interested", () => {
  it("registers, withdraws and re-registers on one stable row, with outbox and audit", async () => {
    const course = await makeCourse({ title: "I1 Course" });
    const { ctx, actor, user } = await learner();

    await setInterest(ctx, actor, course.id, true);
    await setInterest(ctx, actor, course.id, true); // idempotent
    let [row] = await t.db
      .select()
      .from(courseInterests)
      .where(eq(courseInterests.userId, user.id));
    expect(row!.withdrawnAt).toBeNull();
    const rowId = row!.id;
    let listedCourse = (await listCatalogue(ctx, actor))
      .flatMap((g) => g.courses)
      .find((c) => c.id === course.id);
    expect(listedCourse?.interested).toBe(true);

    await setInterest(ctx, actor, course.id, false);
    [row] = await t.db
      .select()
      .from(courseInterests)
      .where(eq(courseInterests.userId, user.id));
    expect(row!.withdrawnAt).not.toBeNull();
    listedCourse = (await listCatalogue(ctx, actor))
      .flatMap((g) => g.courses)
      .find((c) => c.id === course.id);
    expect(listedCourse?.interested).toBe(false);

    await setInterest(ctx, actor, course.id, true);
    const rows = await t.db
      .select()
      .from(courseInterests)
      .where(eq(courseInterests.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe(rowId);
    expect(rows[0]!.withdrawnAt).toBeNull();

    // One outbox row per real change (3), ids only: no names or emails.
    const outbox = await t.db
      .select()
      .from(syncOutbox)
      .where(
        and(
          eq(syncOutbox.aggregateType, "course_interest"),
          eq(syncOutbox.aggregateId, rowId),
        ),
      );
    expect(outbox.map((o) => o.eventType)).toEqual([
      "course_interest.changed",
      "course_interest.changed",
      "course_interest.changed",
    ]);
    expect(JSON.stringify(outbox.map((o) => o.payload))).not.toContain(
      user.email,
    );

    const actions = await auditActions(t.db, user.id);
    expect(
      actions.filter((a) => a === "learn.course_interest.registered"),
    ).toHaveLength(2);
    expect(
      actions.filter((a) => a === "learn.course_interest.withdrawn"),
    ).toHaveLength(1);
  });

  it("refuses draft and archived courses", async () => {
    const draft = await makeCourse({ title: "I2 Draft", status: "draft" });
    const archived = await makeCourse({ title: "I2 Archived", archived: true });
    const { ctx, actor } = await learner();
    await expect(
      setInterest(ctx, actor, draft.id, true),
    ).rejects.toBeInstanceOf(CatalogueError);
    await expect(
      setInterest(ctx, actor, archived.id, true),
    ).rejects.toBeInstanceOf(CatalogueError);
  });

  it("refuses signed-out callers", async () => {
    const course = await makeCourse({ title: "I3 Course" });
    await expect(
      setInterest(makeCtx(t.db), null, course.id, true),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });
});

describe("Admin → Courses", () => {
  it("only the SDP admin (with a passkey) manages topics and listings", async () => {
    const course = await makeCourse({ title: "A1 Course" });
    const { ctx, actor } = await learner();
    await expect(
      saveTopic(ctx, actor, { name: "Nope", sortOrder: 0 }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(
      setCourseListing(ctx, actor, {
        qualificationId: course.id,
        topicIds: [],
        summary: "x",
      }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(
      listInterestedLearners(ctx, actor, course.id),
    ).rejects.toBeInstanceOf(AccessDeniedError);

    const noPasskey = await makeUser(t.db, {
      roles: ["sdp_admin"],
      passkeys: 0,
    });
    const c2 = makeCtx(t.db);
    await expect(
      saveTopic(c2, (await actorFor(c2, noPasskey.id)).actor, {
        name: "Nope",
        sortOrder: 0,
      }),
    ).rejects.toMatchObject({ decision: { result: "stepup" } });
  });

  it("creates, renames and deletes topics; names are unique ignoring case", async () => {
    const { ctx, actor } = await admin();
    const id = await saveTopic(ctx, actor, {
      name: "  Digital & Tech A2 ",
      sortOrder: 1,
    });
    await expect(
      saveTopic(ctx, actor, { name: "digital & tech a2", sortOrder: 0 }),
    ).rejects.toThrow("already exists");
    await expect(
      saveTopic(ctx, actor, { name: "", sortOrder: 0 }),
    ).rejects.toBeInstanceOf(CatalogueError);
    await expect(
      saveTopic(ctx, actor, { name: "Bad pos", sortOrder: -1 }),
    ).rejects.toBeInstanceOf(CatalogueError);
    await saveTopic(ctx, actor, { id, name: "Digital A2", sortOrder: 3 });
    const [topic] = await t.db.select().from(topics).where(eq(topics.id, id));
    expect(topic).toMatchObject({ name: "Digital A2", sortOrder: 3 });

    const course = await makeCourse({ title: "A2 Course", topicId: id });
    expect((await listTopics(ctx)).find((x) => x.id === id)?.courses).toBe(1);
    await deleteTopic(ctx, actor, id);
    const [after] = await t.db
      .select()
      .from(qualifications)
      .where(eq(qualifications.id, course.id));
    expect(
      await t.db
        .select()
        .from(qualificationTopics)
        .where(eq(qualificationTopics.qualificationId, course.id)),
    ).toEqual([]);
    expect(after).toBeDefined();
  });

  it("adds new topics at the end, keeps a renamed topic's place, and saves a dragged order", async () => {
    const { ctx, actor } = await admin();
    const a = await saveTopic(ctx, actor, { name: "Order A" });
    const b = await saveTopic(ctx, actor, { name: "Order B" });
    const c = await saveTopic(ctx, actor, { name: "Order C" });
    const ids = () => listTopics(ctx).then((rows) => rows.map((r) => r.id));
    expect((await ids()).slice(-3)).toEqual([a, b, c]);

    await saveTopic(ctx, actor, { id: a, name: "Order A renamed" });
    expect((await ids()).slice(-3)).toEqual([a, b, c]);

    const before = await ids();
    const others = before.filter((x) => ![a, b, c].includes(x));
    const next = [c, ...others, a, b];
    await reorderTopics(ctx, actor, next);
    expect(await ids()).toEqual(next);
    const rows = await t.db.select().from(topics);
    expect(rows.find((r) => r.id === c)?.sortOrder).toBe(0);
    expect(await auditActions(t.db)).toContain("admin.topics.reordered");

    // Must list every topic exactly once.
    await expect(
      reorderTopics(ctx, actor, next.slice(1)),
    ).rejects.toBeInstanceOf(CatalogueError);
    await expect(
      reorderTopics(ctx, actor, [...next.slice(1), next[1]!]),
    ).rejects.toBeInstanceOf(CatalogueError);
    expect(await ids()).toEqual(next);

    const { ctx: lctx, actor: lactor } = await learner();
    await expect(reorderTopics(lctx, lactor, next)).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
  });

  it("sets a course's topic and description, and lists interested learners", async () => {
    const { ctx, actor, user } = await admin();
    const topicId = await saveTopic(ctx, actor, {
      name: "Business A3",
      sortOrder: 0,
    });
    const course = await makeCourse({ title: "A3 Course" });

    await expect(
      setCourseListing(ctx, actor, {
        qualificationId: course.id,
        topicIds: [topicId],
        summary: "x".repeat(301),
      }),
    ).rejects.toBeInstanceOf(CatalogueError);
    await setCourseListing(ctx, actor, {
      qualificationId: course.id,
      topicIds: [topicId],
      summary: "  Plan and run   projects. ",
    });
    const row = (await listCoursesForAdmin(ctx)).find(
      (c) => c.id === course.id,
    );
    expect(row).toMatchObject({
      topicIds: [topicId],
      summary: "Plan and run projects.",
      interested: 0,
    });

    const a = await learner();
    const b = await learner();
    await setInterest(a.ctx, a.actor, course.id, true);
    await setInterest(b.ctx, b.actor, course.id, true);
    await setInterest(b.ctx, b.actor, course.id, false);
    const interested = await listInterestedLearners(ctx, actor, course.id);
    expect(interested.map((l) => l.userId)).toEqual([a.user.id]);
    expect(
      (await listCoursesForAdmin(ctx)).find((c) => c.id === course.id)
        ?.interested,
    ).toBe(1);
    expect(await auditActions(t.db, user.id)).toContain(
      "admin.course.listing_updated",
    );
  });
});

describe("Admin → Courses table columns (design.md §14, 2026-12-09)", () => {
  it("shows the Skills Programme ID else the curriculum code, and credits (0 for short courses)", async () => {
    const { ctx } = await admin();
    const code = `QC-${++n}-${Date.now()}`;
    const [sp] = await t.db
      .insert(qualifications)
      .values({
        curriculumCode: `${code}-a`,
        skillsProgrammeId: `SP-${code}`,
        credits: 60,
        title: "Q1 Skills programme",
        nqfLevel: 5,
      })
      .returning();
    const [cc] = await t.db
      .insert(qualifications)
      .values({
        curriculumCode: `${code}-b`,
        title: "Q1 Curriculum only",
        nqfLevel: 4,
      })
      .returning();
    const [sc] = await t.db
      .insert(qualifications)
      .values({ kind: "short_course", title: "Q1 Short course" })
      .returning();

    const rows = await listCoursesForAdmin(ctx);
    const byId = (id: string) => rows.find((r) => r.id === id);
    expect(byId(sp!.id)).toMatchObject({ qctoCode: `SP-${code}`, credits: 60 });
    expect(byId(cc!.id)).toMatchObject({ qctoCode: `${code}-b`, credits: 0 });
    expect(byId(sc!.id)).toMatchObject({ qctoCode: null, credits: 0 });
  });
});

describe("Publish and unpublish (design.md §14, 2026-12-03)", () => {
  it("publishing lists the course on Learn with its topic and description; unpublishing hides it", async () => {
    const { ctx, actor, user } = await admin();
    const topicId = await saveTopic(ctx, actor, {
      name: "Publish P1",
      sortOrder: 0,
    });
    const course = await makeCourse({ title: "P1 Course", status: "draft" });
    const viewer = await learner();
    expect(mine(await listCatalogue(viewer.ctx, viewer.actor), "P1 ")).toEqual(
      [],
    );

    await setCoursePublished(ctx, actor, {
      qualificationId: course.id,
      published: true,
      topicIds: [topicId],
      summary: "  Build   web apps. ",
    });
    expect(mine(await listCatalogue(viewer.ctx, viewer.actor), "P1 ")).toEqual([
      { topic: "Publish P1", courses: ["P1 Course"] },
    ]);
    const [row] = await t.db
      .select()
      .from(qualifications)
      .where(eq(qualifications.id, course.id));
    expect(row).toMatchObject({
      status: "active",
      topicId,
      summary: "Build web apps.",
    });
    expect(
      (await listCoursesForAdmin(ctx)).find((c) => c.id === course.id)
        ?.topicIds,
    ).toEqual([topicId]);

    await setCoursePublished(ctx, actor, {
      qualificationId: course.id,
      published: false,
    });
    expect(mine(await listCatalogue(viewer.ctx, viewer.actor), "P1 ")).toEqual(
      [],
    );

    const audits = await t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, course.id));
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        "admin.course.published",
        "admin.course.unpublished",
      ]),
    );
    // Ids and flags only: never the description text.
    expect(JSON.stringify(audits.map((a) => a.after))).not.toContain(
      "web apps",
    );
    expect(await auditActions(t.db, user.id)).toContain(
      "admin.course.published",
    );
  });

  it("only the SDP admin publishes; archived courses and long descriptions are refused", async () => {
    const course = await makeCourse({ title: "P2 Course", status: "draft" });
    const assessorUser = await makeUser(t.db, {
      roles: ["assessor"],
      passkeys: 1,
    });
    const c = makeCtx(t.db);
    const assessor = (await actorFor(c, assessorUser.id)).actor;
    await expect(
      setCoursePublished(c, assessor, {
        qualificationId: course.id,
        published: true,
        topicIds: [],
        summary: "",
      }),
    ).rejects.toBeInstanceOf(AccessDeniedError);

    const { ctx, actor } = await admin();
    await expect(
      setCoursePublished(ctx, actor, {
        qualificationId: course.id,
        published: true,
        topicIds: [],
        summary: "x".repeat(301),
      }),
    ).rejects.toBeInstanceOf(CatalogueError);
    const archived = await makeCourse({
      title: "P2 Archived",
      status: "draft",
      archived: true,
    });
    await expect(
      setCoursePublished(ctx, actor, {
        qualificationId: archived.id,
        published: true,
        topicIds: [],
        summary: "",
      }),
    ).rejects.toThrow("archived");
    const [still] = await t.db
      .select()
      .from(qualifications)
      .where(eq(qualifications.id, course.id));
    expect(still!.status).toBe("draft");
  });

  it("a super admin publishes, unpublishes and manages topics, but can't see interested learners (2026-12-05)", async () => {
    const course = await makeCourse({ title: "P3 Course", status: "draft" });
    const u = await makeUser(t.db, { roles: ["super_admin"], passkeys: 1 });
    const ctx = makeCtx(t.db);
    const actor = (await actorFor(ctx, u.id)).actor;
    const topicId = await saveTopic(ctx, actor, {
      name: "Publish P3",
      sortOrder: 0,
    });
    await setCoursePublished(ctx, actor, {
      qualificationId: course.id,
      published: true,
      topicIds: [topicId],
      summary: "",
    });
    await setCourseListing(ctx, actor, {
      qualificationId: course.id,
      topicIds: [topicId],
      summary: "Short.",
    });
    await setCoursePublished(ctx, actor, {
      qualificationId: course.id,
      published: false,
    });
    await expect(
      listInterestedLearners(ctx, actor, course.id),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });
});

describe("Several topics per course (design.md §14, 2026-12-06)", () => {
  it("lists a course under every one of its topics on Learn, and once in Featured and Interested", async () => {
    const [digital] = await t.db
      .insert(topics)
      .values({ name: `M1 Digital ${Date.now()}`, sortOrder: 1 })
      .returning();
    const [business] = await t.db
      .insert(topics)
      .values({ name: `M1 Business ${Date.now()}`, sortOrder: 2 })
      .returning();
    const both = await makeCourse({
      title: "M1 Digital Marketing",
      topicIds: [business!.id, digital!.id],
    });
    await makeCourse({ title: "M1 Bookkeeping", topicIds: [business!.id] });
    const { ctx, actor } = await learner();
    await setInterest(ctx, actor, both.id, true);

    const catalogue = await listCatalogue(ctx, actor);
    expect(mine(catalogue, "M1 ")).toEqual([
      { topic: digital!.name, courses: ["M1 Digital Marketing"] },
      {
        topic: business!.name,
        courses: ["M1 Bookkeeping", "M1 Digital Marketing"],
      },
    ]);
    const ids = (cs: { id: string }[]) =>
      cs.map((c) => c.id).filter((id) => id === both.id);
    expect(ids(uniqueCourses(catalogue))).toEqual([both.id]);
    expect(ids(newestCourses(catalogue, 1000))).toEqual([both.id]);
    expect(ids(interestedCourses(catalogue))).toEqual([both.id]);
  });

  it("saves several topics in topic order, replaces them, and clears them back to Other courses", async () => {
    const { ctx, actor, user } = await admin();
    const later = await saveTopic(ctx, actor, {
      name: "M2 Later",
      sortOrder: 900,
    });
    const first = await saveTopic(ctx, actor, {
      name: "M2 First",
      sortOrder: 899,
    });
    const third = await saveTopic(ctx, actor, {
      name: "M2 Third",
      sortOrder: 901,
    });
    const course = await makeCourse({ title: "M2 Course" });
    const topicsOf = async () =>
      (await listCoursesForAdmin(ctx)).find((c) => c.id === course.id)
        ?.topicIds;
    const legacy = async () =>
      (
        await t.db
          .select()
          .from(qualifications)
          .where(eq(qualifications.id, course.id))
      )[0]?.topicId;

    // Order follows the topic list; repeats are dropped.
    await setCourseListing(ctx, actor, {
      qualificationId: course.id,
      topicIds: [later, first, later],
      summary: "",
    });
    expect(await topicsOf()).toEqual([first, later]);
    // The old single-topic column follows the first topic (expand/contract).
    expect(await legacy()).toBe(first);
    expect((await listTopics(ctx)).find((x) => x.id === first)?.courses).toBe(
      1,
    );

    await setCourseListing(ctx, actor, {
      qualificationId: course.id,
      topicIds: [third],
      summary: "",
    });
    expect(await topicsOf()).toEqual([third]);

    await setCourseListing(ctx, actor, {
      qualificationId: course.id,
      topicIds: [],
      summary: "",
    });
    expect(await topicsOf()).toEqual([]);
    expect(await legacy()).toBeNull();

    // An unknown topic is refused and nothing changes.
    await setCourseListing(ctx, actor, {
      qualificationId: course.id,
      topicIds: [first],
      summary: "",
    });
    await expect(
      setCourseListing(ctx, actor, {
        qualificationId: course.id,
        topicIds: [first, "00000000-0000-4000-8000-00000000dead"],
        summary: "",
      }),
    ).rejects.toBeInstanceOf(CatalogueError);
    expect(await topicsOf()).toEqual([first]);

    // Audit holds ids and counts only.
    const audits = await t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.entityId, course.id));
    expect(audits.some((a) => JSON.stringify(a.after).includes(first))).toBe(
      true,
    );
    expect(await auditActions(t.db, user.id)).toContain(
      "admin.course.listing_updated",
    );
  });

  it("deleting one of a course's topics keeps its others", async () => {
    const { ctx, actor } = await admin();
    const a = await saveTopic(ctx, actor, { name: "M3 A" });
    const b = await saveTopic(ctx, actor, { name: "M3 B" });
    const course = await makeCourse({ title: "M3 Course", topicIds: [a, b] });
    await deleteTopic(ctx, actor, a);
    expect(
      (await listCoursesForAdmin(ctx)).find((c) => c.id === course.id)
        ?.topicIds,
    ).toEqual([b]);
  });
});
