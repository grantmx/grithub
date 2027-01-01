import { and, eq, isNotNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  answerOptions,
  assessmentAttempts,
  attemptItems,
  auditLog,
  contentItems,
  enrolments,
  learnerGuides,
  libraryResources,
  modules,
  qualifications,
  questionVersions,
  sectionProgress,
  sections,
  users,
} from "db";
import type { AccessContext } from "@/lib/access";
import { SHORT_EXAMPLE_PACKAGE } from "@/lib/contentImport/exampleShortCourse";
import { parsePackage } from "@/lib/contentImport/parse";
import { AccessDeniedError } from "@/lib/server/auth";
import { guidePrefix } from "@/lib/server/complianceDocs";
import { importPackage } from "@/lib/server/contentImport";
import { courseBookHref, courseBookPanel, setCourseBook } from "@/lib/server/courseBook";
import {
  PreviewError,
  type PreviewCheckView,
  gradePreviewPaper,
  newPaperSeed,
  previewCheck,
  previewGuideUrl,
  previewPaper,
  previewProgramme,
  previewSection,
} from "@/lib/server/preview";
import { approveShortCourse } from "@/lib/server/shortCourseApproval";
import { actorFor, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

/**
 * Course preview (design.md §14, 2026-12-06): staff walk through a course as
 * a learner sees it without enrolling, and nothing is written: no enrolment,
 * progress, attempts, served questions or audit rows.
 */

let t: TestDb;
let courseId: string;
let sectionId: string;
let superAdmin: AccessContext;

beforeAll(async () => {
  t = await createTestDb();
  const admin = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
  const adminActor = (await actorFor(makeCtx(t.db), admin.id)).actor;
  const { pkg, findings } = parsePackage(new Map(Object.entries(SHORT_EXAMPLE_PACKAGE)));
  courseId = (await importPackage(makeCtx(t.db), adminActor, pkg!, findings)).qualificationId;
  await approveShortCourse(makeCtx(t.db), adminActor, courseId);
  // A draft course (not listed on Learn) can still be previewed.
  await t.db.update(qualifications).set({ status: "draft" }).where(eq(qualifications.id, courseId));
  const [s] = await t.db
    .select({ id: sections.id })
    .from(sections)
    .innerJoin(modules, eq(modules.id, sections.moduleId))
    .where(eq(modules.qualificationId, courseId))
    .orderBy(modules.sortOrder, sections.sortOrder)
    .limit(1);
  sectionId = s!.id;
  const u = await makeUser(t.db, { roles: ["super_admin"], passkeys: 1 });
  superAdmin = (await actorFor(makeCtx(t.db), u.id)).actor;
});
afterAll(async () => {
  await t?.teardown();
});

async function counts() {
  const n = async (q: Promise<{ n: number }[]>) => Number((await q)[0]?.n ?? 0);
  const c = sql<number>`count(*)::int`;
  return {
    enrolments: await n(t.db.select({ n: c }).from(enrolments)),
    progress: await n(t.db.select({ n: c }).from(sectionProgress)),
    attempts: await n(t.db.select({ n: c }).from(assessmentAttempts)),
    items: await n(t.db.select({ n: c }).from(attemptItems)),
    served: await n(t.db.select({ n: c }).from(questionVersions).where(isNotNull(questionVersions.firstServedAt))),
    audit: await n(t.db.select({ n: c }).from(auditLog)),
  };
}

type Question = Extract<PreviewCheckView, { state: "question" }>;
type Result = Extract<PreviewCheckView, { state: "result" }>;

describe("course preview", () => {
  it("shows the course, a lesson, its checks and the final exam without writing anything", async () => {
    const ctx = makeCtx(t.db);
    const before = await counts();

    const course = await previewProgramme(ctx, superAdmin, courseId);
    expect(course.qualification.kind).toBe("short_course");
    expect(course.outline.length).toBeGreaterThan(0);
    expect(course.outline.every((m) => m.sections.every((s) => s.state === "not_started"))).toBe(true);
    expect(course.firstSectionId).toBe(sectionId);
    expect(course.finalExam?.questionCount).toBeGreaterThan(0);

    const lesson = await previewSection(ctx, superAdmin, sectionId);
    expect(lesson.texts.length).toBeGreaterThan(0);
    expect(lesson.hasCheck).toBe(true);

    const q = (await previewCheck(ctx, superAdmin, sectionId, {})) as Question;
    expect(q.state).toBe("question");
    const graded = (await previewCheck(ctx, superAdmin, sectionId, { n: q.nonce, a: q.options[0]!.token })) as Result;
    expect(graded.state).toBe("result");

    const seed = newPaperSeed();
    const paper = await previewPaper(ctx, superAdmin, courseId, seed);
    expect(paper.state).toBe("paper");
    await gradePreviewPaper(ctx, superAdmin, courseId, seed, new Map());

    expect(await counts()).toEqual(before);
  });

  it("never sends option ids, the version id, correctness or the explanation before grading", async () => {
    const ctx = makeCtx(t.db);
    const q = (await previewCheck(ctx, superAdmin, sectionId, {})) as Question;
    const opts = await t.db.select({ id: answerOptions.id, v: answerOptions.questionVersionId }).from(answerOptions);
    const payload = JSON.stringify(q);
    for (const o of opts) {
      expect(payload).not.toContain(o.id);
      expect(payload).not.toContain(o.v);
    }
    expect(payload).not.toMatch(/isCorrect|correctToken|explanation|feedback|"correct"/i);

    const paper = await previewPaper(ctx, superAdmin, courseId, newPaperSeed());
    const p = JSON.stringify(paper);
    for (const o of opts) {
      expect(p).not.toContain(o.id);
      expect(p).not.toContain(o.v);
    }
    expect(p).not.toMatch(/isCorrect|explanation|feedback|"correct"/i);
  });

  it("grades a check on the server, keeps the order for the same nonce, and walks the whole pool", async () => {
    const ctx = makeCtx(t.db);
    const q1 = (await previewCheck(ctx, superAdmin, sectionId, {})) as Question;
    expect(q1).toMatchObject({ position: 1, tryNo: 1, invalid: false });
    expect(q1.total).toBeGreaterThanOrEqual(3);

    const first = (await previewCheck(ctx, superAdmin, sectionId, { n: q1.nonce, a: q1.options[0]!.token })) as Result;
    // Same nonce: same options in the same order.
    expect(first.options).toEqual(q1.options);
    expect(first.correctToken).not.toBeNull();
    const right = (await previewCheck(ctx, superAdmin, sectionId, { n: q1.nonce, a: first.correctToken! })) as Result;
    expect(right).toMatchObject({ correct: true, canRetry: false });
    const wrongToken = q1.options.find((o) => o.token !== first.correctToken)!.token;
    const wrong = (await previewCheck(ctx, superAdmin, sectionId, { n: q1.nonce, a: wrongToken })) as Result;
    expect(wrong).toMatchObject({ correct: false, canRetry: true, chosenToken: wrongToken });
    // Third try wrong: no more retries, like a learner.
    const last = (await previewCheck(ctx, superAdmin, sectionId, { t: "3", n: q1.nonce, a: wrongToken })) as Result;
    expect(last.canRetry).toBe(false);

    // A made-up or stale token is not graded.
    const bad = (await previewCheck(ctx, superAdmin, sectionId, { n: q1.nonce, a: "not-a-token" })) as Question;
    expect(bad).toMatchObject({ state: "question", invalid: true });

    // Next question in pool, and out-of-range positions fall back to 1.
    const q2 = (await previewCheck(ctx, superAdmin, sectionId, { q: "2" })) as Question;
    expect(q2.position).toBe(2);
    expect(q2.stem).not.toBe(q1.stem);
    expect(((await previewCheck(ctx, superAdmin, sectionId, { q: "999" })) as Question).position).toBe(1);
  });

  it("shows not-yet-approved text in preview, but never a draft edit over published text", async () => {
    const ctx = makeCtx(t.db);
    const before = await previewSection(ctx, superAdmin, sectionId);
    expect(before.unapprovedItems).toBe(0);
    const [item] = await t.db
      .select()
      .from(contentItems)
      .where(and(eq(contentItems.sectionId, sectionId), eq(contentItems.kind, "text")))
      .limit(1);
    // A draft edit (newer version) of published text: preview keeps the published one.
    const [edit] = await t.db
      .insert(contentItems)
      .values({ sectionId, kind: "text", title: item!.title, body: "Draft edit (fake)", sortOrder: item!.sortOrder, status: "draft", version: item!.version + 1 })
      .returning({ id: contentItems.id });
    try {
      const withEdit = await previewSection(ctx, superAdmin, sectionId);
      expect(withEdit.texts.map((x) => x.id)).toEqual(before.texts.map((x) => x.id));
      // Never approved: the newest draft shows, flagged as unapproved.
      await t.db.update(contentItems).set({ status: "draft" }).where(eq(contentItems.id, item!.id));
      const unapproved = await previewSection(ctx, superAdmin, sectionId);
      expect(unapproved.texts.map((x) => x.id)).toContain(edit!.id);
      expect(unapproved.texts.map((x) => x.id)).not.toContain(item!.id);
      expect(unapproved.unapprovedItems).toBe(1);
    } finally {
      await t.db.delete(contentItems).where(eq(contentItems.id, edit!.id));
      await t.db.update(contentItems).set({ status: "published" }).where(eq(contentItems.id, item!.id));
    }
  });

  it("tokens are tied to the viewer: another previewer's tokens don't grade", async () => {
    const ctx = makeCtx(t.db);
    const other = await makeUser(t.db, { roles: ["moderator"], passkeys: 1 });
    const otherActor = (await actorFor(ctx, other.id)).actor;
    const mine = (await previewCheck(ctx, superAdmin, sectionId, {})) as Question;
    const theirs = (await previewCheck(ctx, otherActor, sectionId, { n: mine.nonce, a: mine.options[0]!.token })) as Question;
    expect(theirs).toMatchObject({ state: "question", invalid: true });
  });

  it("marks a final exam paper like a learner's: all correct passes, blank fails", async () => {
    const ctx = makeCtx(t.db);
    const seed = newPaperSeed();
    const paper = await previewPaper(ctx, superAdmin, courseId, seed);
    if (paper.state !== "paper") throw new Error("expected a paper");
    // The same seed draws the same paper.
    expect(await previewPaper(ctx, superAdmin, courseId, seed)).toEqual(paper);

    const blank = await gradePreviewPaper(ctx, superAdmin, courseId, seed, new Map());
    expect(blank).toMatchObject({ raw: 0, passed: false });
    expect(blank!.items).toHaveLength(paper.items.length);

    // Use the revealed answers to pick every correct option's token.
    const answers = new Map<number, string[]>();
    for (const it of paper.items) {
      const result = blank!.items.find((r) => r.position === it.position)!;
      const correctLabels = new Set(result.options.filter((o) => o.correct).map((o) => o.label));
      answers.set(
        it.position,
        it.options.filter((o) => correctLabels.has(o.label)).map((o) => o.token),
      );
    }
    const full = await gradePreviewPaper(ctx, superAdmin, courseId, seed, answers);
    expect(full!.raw).toBe(full!.max);
    expect(full).toMatchObject({ percent: 100, passed: true });
  });

  it("SDP admins, assessors and moderators can preview; learners and facilitators cannot", async () => {
    const ctx = makeCtx(t.db);
    for (const role of ["sdp_admin", "assessor", "moderator"] as const) {
      const u = await makeUser(t.db, { roles: [role], passkeys: 1 });
      const a = (await actorFor(ctx, u.id)).actor;
      await expect(previewProgramme(ctx, a, courseId)).resolves.toBeTruthy();
    }
    for (const roles of [[], ["facilitator"], ["external_evaluator"]] as const) {
      const u = await makeUser(t.db, { roles: [...roles], passkeys: 1 });
      const a = (await actorFor(ctx, u.id)).actor;
      await expect(previewProgramme(ctx, a, courseId)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(previewSection(ctx, a, sectionId)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(previewCheck(ctx, a, sectionId, {})).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(previewPaper(ctx, a, courseId, newPaperSeed())).rejects.toBeInstanceOf(AccessDeniedError);
    }
    // A super admin without a passkey is asked for one.
    const noKey = await makeUser(t.db, { roles: ["super_admin"], passkeys: 0 });
    const nk = (await actorFor(ctx, noKey.id)).actor;
    await expect(previewProgramme(ctx, nk, courseId)).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("staff preview offers the learner guide download, and nothing is recorded (2026-12-23)", async () => {
    process.env.EVIDENCE_STORE = "memory";
    const ctx = makeCtx(t.db);
    const before = await counts();
    expect((await previewProgramme(ctx, superAdmin, courseId)).hasGuide).toBe(false);
    await expect(previewGuideUrl(ctx, superAdmin, courseId)).rejects.toBeInstanceOf(PreviewError);
    // The guide upload itself is covered in form5.test.ts; here only its presence matters.
    const [uploader] = await t.db.select({ id: users.id }).from(users).limit(1);
    const path = `${guidePrefix(courseId)}guide.pdf`;
    await t.db.insert(learnerGuides).values({ qualificationId: courseId, title: "Guide (fake)", version: "1", issuedOn: "2026-11-01", storagePathname: path, sizeBytes: 1, sha256: "0".repeat(64), uploadedBy: uploader!.id });
    expect((await previewProgramme(ctx, superAdmin, courseId)).hasGuide).toBe(true);
    const url = await previewGuideUrl(ctx, superAdmin, courseId);
    expect(url).toContain("download=1");
    // Previewing writes nothing (a refused attempt below is audited by design, so count first).
    expect((await counts()).audit).toBe(before.audit);
    const learner = await makeUser(t.db, { roles: [], passkeys: 1 });
    const la = (await actorFor(ctx, learner.id)).actor;
    await expect(previewGuideUrl(ctx, la, courseId)).rejects.toBeInstanceOf(AccessDeniedError);
    delete process.env.EVIDENCE_STORE;
  });

  it("unknown courses, sections and bad seeds are not found", async () => {
    const ctx = makeCtx(t.db);
    const missing = "00000000-0000-4000-8000-000000000000";
    await expect(previewProgramme(ctx, superAdmin, missing)).rejects.toBeInstanceOf(PreviewError);
    await expect(previewSection(ctx, superAdmin, missing)).rejects.toBeInstanceOf(PreviewError);
    await expect(previewPaper(ctx, superAdmin, courseId, "short")).rejects.toBeInstanceOf(PreviewError);
  });
});

describe("digital book (2027-01-01)", () => {
  it("shows a button only for a published library item chosen for the course", async () => {
    const ctx = makeCtx(t.db);
    expect((await previewProgramme(ctx, superAdmin, courseId)).bookHref).toBeNull();
    const [link] = await t.db
      .insert(libraryResources)
      .values({ title: "Book (fake)", kind: "link", url: "https://example.com/book", published: true })
      .returning({ id: libraryResources.id });
    const [pdf] = await t.db
      .insert(libraryResources)
      .values({ title: "Book file (fake)", kind: "document", storageKey: "library/x/book.pdf", fileName: "book.pdf", published: true })
      .returning({ id: libraryResources.id });

    await setCourseBook(ctx, superAdmin, { qualificationId: courseId, resourceId: link!.id });
    expect((await previewProgramme(ctx, superAdmin, courseId)).bookHref).toBe(`/library/${link!.id}/open`);

    // Choosing another replaces it; a PDF opens in the browser.
    await setCourseBook(ctx, superAdmin, { qualificationId: courseId, resourceId: pdf!.id });
    expect((await courseBookPanel(ctx, superAdmin, courseId)).selectedId).toBe(pdf!.id);
    expect(await courseBookHref(ctx, courseId)).toBe(`/library/${pdf!.id}/view`);

    await t.db.update(libraryResources).set({ published: false }).where(eq(libraryResources.id, pdf!.id));
    expect(await courseBookHref(ctx, courseId)).toBeNull();

    await setCourseBook(ctx, superAdmin, { qualificationId: courseId, resourceId: null });
    expect((await courseBookPanel(ctx, superAdmin, courseId)).selectedId).toBeNull();

    const learner = await makeUser(t.db, { roles: [], passkeys: 1 });
    const la = (await actorFor(ctx, learner.id)).actor;
    await expect(setCourseBook(ctx, la, { qualificationId: courseId, resourceId: link!.id })).rejects.toBeInstanceOf(AccessDeniedError);
  });
});
