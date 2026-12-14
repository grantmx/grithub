import { and, desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contentApprovals, contentItems, practicalBriefs, questionVersions, questions, sections } from "db";
import type { AccessContext, StaffRole } from "@/lib/access";
import { parsePackage, type PackageFiles } from "@/lib/contentImport/parse";
import { AccessDeniedError } from "@/lib/server/auth";
import { createQuestionVersion } from "@/lib/server/authoring";
import { addVariant, getBriefForWordingEdit, saveBriefWording } from "@/lib/server/briefAuthoring";
import { approveAll, approveBothStages, recordReview, resolveReviewFlag } from "@/lib/server/contentApproval";
import { importPackage } from "@/lib/server/contentImport";
import {
  approvableAll,
  courseReviewSummaries,
  getTextForEdit,
  moduleFullyApproved,
  nextInQueue,
  nextToReview,
  reviewBrief,
  reviewOverview,
  reviewSection,
  reviewTopic,
  ReviewError,
  type ModuleReview,
  saveSectionText,
  shortCourseFullyApproved,
  shortCourseShown,
  topicOf,
} from "@/lib/server/contentReview";
import { checkRows, questionCsv, section1, syntheticPackage } from "./contentImportFixture";
import { actorFor, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

/** Content review screens and the "LMS edit wins" re-import rule (design.md §14, 2026-12-03). */

let t: TestDb;
let admin: AccessContext;
let assessor: AccessContext;
let moderator: AccessContext;
let both: AccessContext;
let facilitator: AccessContext;
let superAdmin: AccessContext;
let s1: string;
let s2: string;
let km: string;

async function staff(roles: StaffRole[]): Promise<AccessContext> {
  const u = await makeUser(t.db, { roles, passkeys: 1 });
  return (await actorFor(makeCtx(t.db), u.id)).actor;
}

async function runImport(files: PackageFiles) {
  const { pkg, findings } = parsePackage(files);
  return importPackage(makeCtx(t.db), admin, pkg!, findings);
}

beforeAll(async () => {
  t = await createTestDb();
  admin = await staff(["sdp_admin"]);
  assessor = await staff(["assessor"]);
  moderator = await staff(["moderator"]);
  both = await staff(["assessor", "moderator"]);
  facilitator = await staff(["facilitator"]);
  superAdmin = await staff(["super_admin"]);
  await runImport(syntheticPackage());
  const [a] = await t.db.select().from(sections).where(eq(sections.externalRef, "KM-01-S01"));
  const [b] = await t.db.select().from(sections).where(eq(sections.externalRef, "KM-01-S02"));
  s1 = a!.id;
  s2 = b!.id;
  km = a!.moduleId;
});
afterAll(async () => {
  await t?.teardown();
});

describe("content review: reading", () => {
  it("a module is fully approved only with content, every item approved and no open module notes", () => {
    const counts = { total: 3, waitingAssessor: 0, waitingModerator: 0, sentBack: 0, approved: 3 };
    const flag = (status: "open" | "resolved") => ({ status }) as ModuleReview["flags"][number];
    expect(moduleFullyApproved({ counts, flags: [] })).toBe(true);
    expect(moduleFullyApproved({ counts, flags: [flag("resolved")] })).toBe(true);
    expect(moduleFullyApproved({ counts, flags: [flag("open")] })).toBe(false);
    expect(moduleFullyApproved({ counts: { ...counts, approved: 2, waitingModerator: 1 }, flags: [] })).toBe(false);
    expect(moduleFullyApproved({ counts: { ...counts, total: 0, approved: 0 }, flags: [] })).toBe(false);
  });

  it("reviewers don't see fully approved short courses; read-only viewers see them", () => {
    const done = { pending: 0, examOpen: true };
    expect(shortCourseFullyApproved(done)).toBe(true);
    expect(shortCourseFullyApproved({ pending: 2, examOpen: true })).toBe(false);
    expect(shortCourseFullyApproved({ pending: 0, examOpen: false })).toBe(false);
    expect(shortCourseShown(done, true)).toBe(false);
    expect(shortCourseShown(done, false)).toBe(true);
    expect(shortCourseShown({ pending: 0, examOpen: false }, true)).toBe(true);
    expect(shortCourseShown({ pending: 3, examOpen: false }, true)).toBe(true);
  });

  it("groups by topic ref", () => {
    expect(topicOf("KM-02-KT01-KT0101")).toBe("KM-02-KT01");
    expect(topicOf("KM-02-KT11-IAC1101")).toBe("KM-02-KT11");
    expect(topicOf("PM-02-PS07")).toBe("PM-02-PS07");
  });

  it("is for assessors, moderators and SDP admins only", async () => {
    const ctx = makeCtx(t.db);
    await expect(reviewOverview(ctx, facilitator)).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(reviewSection(ctx, facilitator, s1)).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(reviewOverview(ctx, admin)).resolves.toBeDefined();
  });

  it("overview: lessons with their checks, bank questions by topic, then the brief; all waiting for the assessor", async () => {
    const mods = await reviewOverview(makeCtx(t.db), assessor);
    const kmod = mods.find((m) => m.id === km)!;
    expect(kmod.groups.map((g) => [g.kind, g.ref])).toEqual([
      ["section", "KM-01-S01"],
      ["section", "KM-01-S02"],
      ["topic", "KM-01-KT01"],
    ]);
    // Section one: 1 text + 3 checks; bank questions (which also name a lesson) are not in it.
    expect(kmod.groups[0]!.counts).toMatchObject({ total: 4, waitingAssessor: 4, approved: 0 });
    expect(kmod.groups[2]!.counts).toMatchObject({ total: 2, waitingAssessor: 2 });
    const pm = mods.find((m) => m.groups.some((g) => g.kind === "brief"))!;
    expect(pm.groups.find((g) => g.kind === "brief")!.ref).toBe("PM-01-PS01-BRIEF");
  });

  it("one module's rows on their own, as fetched when its table is opened (design.md §14, 2026-12-09)", async () => {
    const ctx = makeCtx(t.db);
    const all = await reviewOverview(ctx, assessor);
    const only = await reviewOverview(ctx, assessor, { moduleIds: [km] });
    expect(only.map((m) => m.id)).toEqual([km]);
    expect(only[0]).toEqual(all.find((m) => m.id === km));
    expect(await reviewOverview(ctx, assessor, { moduleIds: [] })).toEqual([]);
    await expect(reviewOverview(ctx, facilitator, { moduleIds: [km] })).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("lesson page: text with its reviewer notes, check questions with the key", async () => {
    const page = await reviewSection(makeCtx(t.db), moderator, s1);
    expect(page.items.map((i) => i.type)).toEqual(["content_item", "question_version", "question_version", "question_version"]);
    const text = page.items[0]!;
    expect(text.flags.length).toBeGreaterThan(0);
    expect(text.content.kind === "text" && text.content.body).not.toMatch(/<!--|ADDED/);
    const q = page.items[1]!.content;
    expect(q.kind === "question" && q.options.filter((o) => o.correct)).toHaveLength(1);
    expect(q.kind === "question" && q.ref).toBe("KM-01-S01-Q01");
  });

  it("topic page lists only bank questions; unknown ids are not found", async () => {
    const page = await reviewTopic(makeCtx(t.db), assessor, km, "KM-01-KT01");
    expect(page.items.map((i) => i.content.kind === "question" && i.content.ref)).toEqual(["KM-01-B001", "KM-01-B002"]);
    await expect(reviewTopic(makeCtx(t.db), assessor, km, "KM-01-KT99")).rejects.toBeInstanceOf(ReviewError);
    await expect(reviewSection(makeCtx(t.db), assessor, "not-a-uuid")).rejects.toBeInstanceOf(ReviewError);
  });
});

describe("Admin → Courses review column (design.md §14, 2026-12-13)", () => {
  it("counts what isn't approved and the open notes, and links to the first page needing review", async () => {
    const ctx = makeCtx(t.db);
    const mods = await reviewOverview(ctx, admin);
    const courseId = mods.find((m) => m.id === km)!.course.id;
    const summary = (await courseReviewSummaries(ctx, admin)).get(courseId)!;
    const waiting = mods.filter((m) => m.course.id === courseId).reduce((n, m) => n + m.counts.total - m.counts.approved, 0);
    expect(summary.pending).toBe(waiting);
    expect(summary.pending).toBeGreaterThan(0);
    const [notesRow] = await t.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM review_flags WHERE status = 'open'`;
    expect(summary.notes).toBe(notesRow!.n);
    expect(summary.href).toBe(`/staff/content-review/section/${s1}`);
  });

  it("is for the people who can open Content review", async () => {
    await expect(courseReviewSummaries(makeCtx(t.db), facilitator)).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(courseReviewSummaries(makeCtx(t.db), superAdmin)).resolves.toBeInstanceOf(Map);
  });
});

describe("content review: next page after Approve all (design.md §14, 2026-12-09)", () => {
  const counts = (waitingAssessor: number, waitingModerator = 0) => ({ total: 9, waitingAssessor, waitingModerator, sentBack: 0, approved: 0 });
  const mod = (id: string, kind: "accredited" | "short_course", groups: [string, number, number?][]): ModuleReview => ({
    id,
    course: { id: `c-${id}`, title: "Course", kind },
    code: `CODE-${id}`,
    ref: null,
    title: `Module ${id}`,
    counts: counts(0),
    flags: [],
    groups: groups.map(([href, a, m]) => ({ kind: "section" as const, href, ref: href, title: `Lesson ${href}`, counts: counts(a, m ?? 0) })),
  });
  const mods = [
    mod("short", "short_course", [["s1", 5]]),
    mod("a", "accredited", [["a1", 1], ["a2", 0], ["a3", 2, 1]]),
    mod("b", "accredited", [["b1", 0, 3], ["b2", 4]]),
  ];

  it("same module first, then the next module, then round to skipped pages; never short courses", () => {
    expect(nextInQueue(mods, "assessor", "a1")).toMatchObject({ href: "a3", module: { id: "a" } });
    expect(nextInQueue(mods, "assessor", "a3")).toMatchObject({ href: "b2", module: { id: "b" } });
    expect(nextInQueue(mods, "assessor", "b2")).toMatchObject({ href: "a1" });
    expect(nextInQueue(mods, "moderator", "a3")).toMatchObject({ href: "b1" });
  });

  it("null when nothing else waits for this stage; an unknown page starts from the top", () => {
    expect(nextInQueue(mods, "moderator", "b1")).toMatchObject({ href: "a3" });
    expect(nextInQueue([mod("a", "accredited", [["a1", 1]])], "assessor", "a1")).toBeNull();
    expect(nextInQueue(mods, "assessor", "/elsewhere")).toMatchObject({ href: "a1" });
  });

  it("pages with open notes count too, and the rest of the current course comes first (design.md §14, 2026-12-13)", () => {
    // Courses interleave in module order: x (course X), y (course Y), x2 (course X again).
    const inCourse = (m: ModuleReview, courseId: string): ModuleReview => ({ ...m, course: { ...m.course, id: courseId } });
    const list = [
      inCourse(mod("x", "accredited", [["x1", 0], ["x2", 0]]), "X"),
      inCourse(mod("y", "accredited", [["y1", 2]]), "Y"),
      inCourse(mod("x2", "accredited", [["x3", 0], ["x4", 0]]), "X"),
    ];
    // Nothing waits in course X, only notes: Skip follows the notes, past course Y's waiting lesson.
    const notes = new Map([["x2", 1], ["x4", 3]]);
    expect(nextInQueue(list, "assessor", "x1", notes)).toMatchObject({ href: "x2" });
    expect(nextInQueue(list, "assessor", "x2", notes)).toMatchObject({ href: "x4", module: { id: "x2" } });
    // Course X done: on to the next page with work, in list order.
    expect(nextInQueue(list, "assessor", "x4", notes)).toMatchObject({ href: "y1" });
    // Without notes, pages with nothing waiting are passed over as before.
    expect(nextInQueue(list, "assessor", "x1")).toMatchObject({ href: "y1" });
  });

  it("from the imported package: lesson one leads to lesson two", async () => {
    const next = await nextToReview(makeCtx(t.db), assessor, "assessor", `/staff/content-review/section/${s1}`);
    expect(next).toMatchObject({ href: `/staff/content-review/section/${s2}`, kind: "section", module: { id: km } });
  });
});

describe("content review: approving", () => {
  it("Approve all leaves out items with unchecked notes, and refuses them if sent anyway", async () => {
    const ctx = makeCtx(t.db);
    const page = await reviewSection(ctx, assessor, s1);
    const approvable = approvableAll(page.items, "assessor", assessor.userId);
    expect(approvable.map((i) => i.type)).toEqual(["question_version", "question_version", "question_version"]);
    // Sending the text too: refused as a whole, nothing recorded.
    await expect(approveAll(ctx, assessor, "assessor", page.items.map((i) => ({ type: i.type, targetId: i.id })))).rejects.toMatchObject({ code: "flags" });
    const recorded = await t.db.select().from(contentApprovals).where(eq(contentApprovals.reviewerId, assessor.userId));
    expect(recorded).toHaveLength(0);
  });

  it("assessor approves the page after ticking the notes; the same person can't approve as moderator; another moderator publishes", async () => {
    const ctx = makeCtx(t.db);
    let page = await reviewSection(ctx, both, s1);
    for (const f of page.items[0]!.flags) await resolveReviewFlag(ctx, both, f.id);
    page = await reviewSection(ctx, both, s1);
    const all = approvableAll(page.items, "assessor", both.userId);
    expect(all).toHaveLength(4);
    expect((await approveAll(ctx, both, "assessor", all.map((i) => ({ type: i.type, targetId: i.id })))).approved).toBe(4);

    page = await reviewSection(ctx, both, s1);
    expect(page.items.every((i) => i.status.waitingFor === "moderator")).toBe(true);
    expect(page.items[0]!.status.assessor?.reviewerId).toBe(both.userId);
    // Own assessor approvals are not offered to the same person as moderator, and are refused.
    expect(approvableAll(page.items, "moderator", both.userId)).toHaveLength(0);
    await expect(approveAll(ctx, both, "moderator", page.items.map((i) => ({ type: i.type, targetId: i.id })))).rejects.toMatchObject({ code: "same_person" });

    const mine = approvableAll(page.items, "moderator", moderator.userId);
    expect(mine).toHaveLength(4);
    await approveAll(ctx, moderator, "moderator", mine.map((i) => ({ type: i.type, targetId: i.id })));
    page = await reviewSection(ctx, moderator, s1);
    expect(page.items.every((i) => i.status.waitingFor === null)).toBe(true);
    const [text] = await t.db.select().from(contentItems).where(eq(contentItems.id, page.items[0]!.id));
    expect(text!.status).toBe("published");
    const [q] = await t.db.select().from(questions).where(eq(questions.externalRef, "KM-01-S01-Q01"));
    expect(q!.status).toBe("active");
  });

  it("a send-back shows as sent back for the assessor, and is decided on its own", async () => {
    const ctx = makeCtx(t.db);
    const page = await reviewSection(ctx, assessor, s2);
    const q = page.items.find((i) => i.type === "question_version")!;
    await recordReview(ctx, assessor, { type: q.type, targetId: q.id, stage: "assessor", outcome: "changes_requested", note: "Two answers could be right." });
    const after = await reviewSection(ctx, assessor, s2);
    const again = after.items.find((i) => i.id === q.id)!;
    expect(again.status).toMatchObject({ waitingFor: "assessor", sentBack: true });
    expect(again.status.assessor?.note).toBe("Two answers could be right.");
    expect(approvableAll(after.items, "assessor", assessor.userId).some((i) => i.id === q.id)).toBe(false);
  });

  it("a super admin approves both stages alone, one item or the page at once (design.md §14, 2026-12-05)", async () => {
    const ctx = makeCtx(t.db);
    // Only super admins get the one-step "assessor and moderator" approval.
    await expect(approveBothStages(ctx, both, [])).rejects.toBeInstanceOf(AccessDeniedError);

    let page = await reviewSection(ctx, superAdmin, s2);
    for (const f of page.items.flatMap((i) => i.flags)) if (f.status === "open") await resolveReviewFlag(ctx, superAdmin, f.id);
    page = await reviewSection(ctx, superAdmin, s2);

    // The sent-back question: approved as assessor, then as moderator, by the same super admin.
    const sentBack = page.items.find((i) => i.status.sentBack)!;
    await recordReview(ctx, superAdmin, { type: sentBack.type, targetId: sentBack.id, stage: "assessor", outcome: "approved" });
    page = await reviewSection(ctx, superAdmin, s2);
    const waiting = page.items.find((i) => i.id === sentBack.id)!;
    expect(approvableAll([waiting], "moderator", superAdmin.userId, true)).toHaveLength(1);
    await recordReview(ctx, superAdmin, { type: waiting.type, targetId: waiting.id, stage: "moderator", outcome: "approved" });

    // The rest of the page in one step.
    page = await reviewSection(ctx, superAdmin, s2);
    const rest = approvableAll(page.items, "assessor", superAdmin.userId, true);
    expect(rest.length).toBeGreaterThan(0);
    const { approved } = await approveBothStages(ctx, superAdmin, rest.map((i) => ({ type: i.type, targetId: i.id })));
    expect(approved).toBe(rest.length);
    page = await reviewSection(ctx, superAdmin, s2);
    expect(page.items.every((i) => i.status.waitingFor === null)).toBe(true);
    const records = await t.db.select().from(contentApprovals).where(eq(contentApprovals.reviewerId, superAdmin.userId));
    expect(records.filter((r) => r.stage === "assessor")).toHaveLength(rest.length + 1);
    expect(records.filter((r) => r.stage === "moderator")).toHaveLength(rest.length + 1);
  });
});

describe("lesson-text editor and re-import", () => {
  it("is for assessors; saves a new draft version marked as an LMS edit; refuses stale or unsafe edits", async () => {
    const ctx = makeCtx(t.db);
    const page = await reviewSection(ctx, assessor, s1);
    const v1 = page.items[0]!;
    await expect(getTextForEdit(ctx, moderator, v1.id)).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(saveSectionText(ctx, assessor, v1.id, { title: "Fake section one", body: "![](https://example.invalid/x.png)" })).rejects.toBeInstanceOf(ReviewError);

    const body = (v1.content.kind === "text" ? v1.content.body : "") + "\n\nAn assessor's clarification.";
    const saved = await saveSectionText(ctx, assessor, v1.id, { title: "Fake section one", body });
    expect(saved.version).toBe(v1.version + 1);
    const [row] = await t.db.select().from(contentItems).where(eq(contentItems.id, saved.itemId));
    expect(row).toMatchObject({ status: "draft", editedInLms: true });
    // Editing the old version again is stale.
    await expect(saveSectionText(ctx, assessor, v1.id, { title: "x", body: "y" })).rejects.toMatchObject({ code: "stale" });

    // The approved version keeps serving; the review page shows the new one with the change against the old.
    const now = await reviewSection(ctx, moderator, s1);
    const text = now.items[0]!;
    expect(text.id).toBe(saved.itemId);
    expect(text.status.waitingFor).toBe("assessor");
    expect(text.content.kind === "text" && text.content.previous?.version).toBe(v1.version);
  });

  it("a re-import leaves the LMS edit alone and reports it; a package change is reported as a conflict", async () => {
    const same = await runImport(syntheticPackage());
    expect(same.counts.keptLmsEdits).toBe(1);
    expect(same.counts.conflicts).toBe(0);
    expect(same.findings).toEqual(expect.arrayContaining([expect.objectContaining({ code: "lms_edit", where: "KM-01-S01" })]));

    const f = syntheticPackage();
    f.set("modules/01-fake/sections/01-one.md", section1.replace("More text.", "More text, from the package."));
    const changed = await runImport(f);
    expect(changed.counts.conflicts).toBe(1);
    expect(changed.findings).toEqual(expect.arrayContaining([expect.objectContaining({ code: "lms_conflict", where: "KM-01-S01", level: "warning" })]));
    const [newest] = await t.db
      .select()
      .from(contentItems)
      .where(and(eq(contentItems.sectionId, s1), eq(contentItems.kind, "text")))
      .orderBy(desc(contentItems.version))
      .limit(1);
    expect(newest!.editedInLms).toBe(true);
    expect(newest!.body).toContain("An assessor's clarification.");
  });

  it("question edits are marked and kept on re-import", async () => {
    const ctx = makeCtx(t.db);
    const [q] = await t.db.select().from(questions).where(eq(questions.externalRef, "KM-01-S02-Q02"));
    await createQuestionVersion(ctx, assessor, q!.id, {
      stem: "Fake check stem five, clearer?",
      feedback: "Fake explanation.",
      options: [
        { label: "Right answer", correct: true, pinned: null },
        { label: "Wrong answer", correct: false, pinned: null },
        { label: "Another wrong answer", correct: false, pinned: null },
      ],
      criteria: [],
    });
    const [v] = await t.db.select().from(questionVersions).where(eq(questionVersions.questionId, q!.id)).orderBy(desc(questionVersions.versionNo)).limit(1);
    expect(v!.editedInLms).toBe(true);

    const rows = checkRows();
    rows[4]!.stem = "Fake check stem five, from the package?";
    const f = syntheticPackage();
    f.set("question-bank/section-checks.csv", questionCsv(rows));
    const r = await runImport(f);
    expect(r.findings).toEqual(expect.arrayContaining([expect.objectContaining({ code: "lms_conflict", where: "KM-01-S02-Q02" })]));
    const [still] = await t.db.select().from(questionVersions).where(eq(questionVersions.questionId, q!.id)).orderBy(desc(questionVersions.versionNo)).limit(1);
    expect(still!.stem).toBe("Fake check stem five, clearer?");
  });

  it("brief edits in the LMS are kept on re-import", async () => {
    const ctx = makeCtx(t.db);
    const [b] = await t.db.select().from(practicalBriefs).where(eq(practicalBriefs.externalRef, "PM-01-PS01-BRIEF"));
    expect(b!.importHash).toBeTruthy();
    await addVariant(ctx, admin, b!.id, "C", "Fake bakery instructions.");
    const [edited] = await t.db.select().from(practicalBriefs).where(eq(practicalBriefs.id, b!.id));
    expect(edited!.editedInLmsAt).not.toBeNull();

    const r = await runImport(syntheticPackage());
    expect(r.findings).toEqual(expect.arrayContaining([expect.objectContaining({ code: "lms_edit", where: "PM-01-PS01-BRIEF" })]));
    const page = await reviewBrief(ctx, assessor, b!.id);
    const c = page.items[0]!.content;
    expect(c.kind === "brief" && c.variants.map((v) => v.label)).toEqual(["A", "B", "C"]);
    expect(page.items[0]!.editedInLms).toBe(true);
  });
});

describe("brief wording editor (design.md §14, 2026-12-09)", () => {
  it("assessors and SDP admins edit title, instructions, marking guide and criteria/variant wording in place; moderators can't", async () => {
    const ctx = makeCtx(t.db);
    const [b] = await t.db.select().from(practicalBriefs).where(eq(practicalBriefs.externalRef, "PM-01-PS01-BRIEF"));
    await expect(getBriefForWordingEdit(ctx, moderator, b!.id)).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(getBriefForWordingEdit(ctx, facilitator, b!.id)).rejects.toBeInstanceOf(AccessDeniedError);
    const d = await getBriefForWordingEdit(ctx, assessor, b!.id);
    expect(d.locked).toBeNull();
    expect(d.criteria.length).toBeGreaterThan(0);

    const input = {
      title: "Fake practical, reworded",
      instructions: "## Your task\n\nSubmit the reworded evidence.",
      markingGuide: "Look for the reworded thing.",
      criteria: d.criteria.map((c) => ({ id: c.id, label: `${c.label} (reworded)`, guidance: "New guidance" })),
      variants: d.variants.map((v) => ({ id: v.id, instructions: `Variant ${v.label} reworded.` })),
    };
    await expect(saveBriefWording(ctx, moderator, b!.id, input)).rejects.toBeInstanceOf(AccessDeniedError);
    await saveBriefWording(ctx, assessor, b!.id, input);

    const page = await reviewBrief(ctx, assessor, b!.id);
    const c = page.items[0]!.content;
    expect(c.kind).toBe("brief");
    if (c.kind !== "brief") return;
    expect(c.title).toBe("Fake practical, reworded");
    expect(c.instructions).toBe(input.instructions);
    expect(c.markingGuide).toBe("Look for the reworded thing.");
    expect(c.criteria.every((k) => k.label.endsWith("(reworded)") && k.guidance === "New guidance")).toBe(true);
    expect(c.criteria.map((k) => k.code)).toEqual(d.criteria.map((k) => k.code));
    expect(c.variants.map((v) => v.label)).toEqual(d.variants.map((v) => v.label));
    expect(c.variants.every((v) => v.instructions.endsWith("reworded."))).toBe(true);
    expect(page.items[0]!.editedInLms).toBe(true);

    // SDP admins may save too.
    await saveBriefWording(ctx, admin, b!.id, { ...input, title: "Fake practical" });
  });

  it("refuses empty or unsafe wording and ids from another brief", async () => {
    const ctx = makeCtx(t.db);
    const [b] = await t.db.select().from(practicalBriefs).where(eq(practicalBriefs.externalRef, "PM-01-PS01-BRIEF"));
    const base = { title: "T", instructions: "Do it.", markingGuide: "", criteria: [], variants: [] };
    await expect(saveBriefWording(ctx, assessor, b!.id, { ...base, title: " " })).rejects.toMatchObject({ code: "invalid" });
    await expect(saveBriefWording(ctx, assessor, b!.id, { ...base, instructions: "" })).rejects.toMatchObject({ code: "invalid" });
    await expect(saveBriefWording(ctx, assessor, b!.id, { ...base, instructions: "![](https://example.org/x.png)" })).rejects.toMatchObject({ code: "invalid" });
    await expect(
      saveBriefWording(ctx, assessor, b!.id, { ...base, criteria: [{ id: "00000000-0000-4000-8000-000000000000", label: "x", guidance: "" }] }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("is locked once the assessor approves it", async () => {
    const ctx = makeCtx(t.db);
    const [b] = await t.db.select().from(practicalBriefs).where(eq(practicalBriefs.externalRef, "PM-01-PS01-BRIEF"));
    const page = await reviewBrief(ctx, assessor, b!.id);
    for (const f of page.items[0]!.flags) if (f.status === "open") await resolveReviewFlag(ctx, assessor, f.id);
    await recordReview(ctx, assessor, { type: "practical_brief", targetId: b!.id, stage: "assessor", outcome: "approved" });
    const d = await getBriefForWordingEdit(ctx, assessor, b!.id);
    expect(d.locked).toMatch(/approved/);
    await expect(
      saveBriefWording(ctx, assessor, b!.id, { title: "x", instructions: "y", markingGuide: "", criteria: [], variants: [] }),
    ).rejects.toMatchObject({ code: "submitted" });
  });
});
