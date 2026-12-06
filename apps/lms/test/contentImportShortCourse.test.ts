import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { zipSync } from "fflate";
import {
  assessmentBlueprints,
  assessmentSchedules,
  blueprintRules,
  cohorts,
  contentItems,
  curriculumComponents,
  modules,
  qualifications,
  questionVersions,
  questions,
  reviewFlags,
  sections,
} from "db";
import type { AccessContext } from "@/lib/access";
import { type PackageFiles, parsePackage } from "@/lib/contentImport/parse";
import { allocateExam } from "@/lib/contentImport/parseShortCourse";
import {
  SHORT_CHECK_PROMPT,
  SHORT_EXAMPLE_FOLDER,
  SHORT_EXAMPLE_PACKAGE,
  SHORT_PACKAGE_SPEC,
  SHORT_WRITE_PROMPT,
} from "@/lib/contentImport/exampleShortCourse";
import { EXAMPLE_PACKAGE } from "@/lib/contentImport/examplePackage";
import { readPackageZip } from "@/lib/contentImport/files";
import { formatReport } from "@/lib/contentImport/report";
import { SHORT_COURSE_STEPS, type ImportProgress } from "@/lib/contentImport/steps";
import { AccessDeniedError } from "@/lib/server/auth";
import { ApprovalError, recordReview } from "@/lib/server/contentApproval";
import { ImportError, importPackage } from "@/lib/server/contentImport";
import { approveShortCourse, shortCourseReviewState } from "@/lib/server/shortCourseApproval";
import { runPackageImport } from "@/lib/server/contentImportRun";
import { actorFor, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

/** Short-course packages (ADR-022). All content is made up. */

const example = (): PackageFiles => new Map(Object.entries(SHORT_EXAMPLE_PACKAGE));
const withFile = (path: string, text: string | null): PackageFiles => {
  const f = example();
  if (text === null) f.delete(path);
  else f.set(path, text);
  return f;
};
const errors = (files: PackageFiles) => parsePackage(files).findings.filter((f) => f.level === "error");
const codes = (files: PackageFiles) => errors(files).map((f) => f.code);
const enc = new TextEncoder();
const zipOf = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, enc.encode(v)])));

const COURSE = SHORT_EXAMPLE_PACKAGE["course.yaml"]!;
const CHECKS = SHORT_EXAMPLE_PACKAGE["questions/lesson-checks.csv"]!;
const EXAM = SHORT_EXAMPLE_PACKAGE["questions/final-exam.csv"]!;

describe("short-course example package and prompts", () => {
  it("passes the check with no errors or warnings", () => {
    const zipped: Record<string, string> = {};
    for (const [k, v] of Object.entries(SHORT_EXAMPLE_PACKAGE)) zipped[`${SHORT_EXAMPLE_FOLDER}/${k}`] = v;
    zipped[`${SHORT_EXAMPLE_FOLDER}/PACKAGE-SPEC.md`] = SHORT_PACKAGE_SPEC;
    const read = readPackageZip(zipOf(zipped));
    const { pkg, findings } = parsePackage(read.files);
    expect([...read.findings, ...findings].filter((f) => f.level !== "info")).toEqual([]);
    expect(pkg!.kind).toBe("short_course");
    expect(pkg!.qualification).toMatchObject({ kind: "short_course", externalRef: "SC-customer-service-basics", curriculumCode: null, nqfLevel: null });
    expect(pkg!.qualification.modules.map((m) => [m.ref, m.credits])).toEqual([["M01", null], ["M02", null]]);
    expect(pkg!.sections.map((s) => s.ref)).toEqual(["M01-L01", "M01-L02", "M02-L01", "M02-L02"]);
    expect(pkg!.components.map((c) => c.ref)).toEqual(["M01", "M02"]);
    expect(pkg!.finalExam).toEqual({ questions: 6, passMarkPercent: 70, maxAttempts: 3, timeLimitMinutes: null, rules: [{ moduleRef: "M01", count: 3 }, { moduleRef: "M02", count: 3 }] });
    const multi = pkg!.questions.find((q) => q.ref === "SC-customer-service-basics/M02-E005")!;
    expect(multi.type).toBe("multi");
    expect(multi.options.filter((o) => o.correct)).toHaveLength(3);
    expect(pkg!.flags).toHaveLength(1);
  });

  it("the write and check prompts carry the full spec", () => {
    expect(SHORT_WRITE_PROMPT).toContain(SHORT_PACKAGE_SPEC);
    expect(SHORT_CHECK_PROMPT).toContain(SHORT_PACKAGE_SPEC);
    for (const file of ["course.yaml", "lesson-checks.csv", "final-exam.csv", "module.yaml"]) expect(SHORT_PACKAGE_SPEC).toContain(file);
  });

  it("a package can't be both a short course and a QCTO programme", () => {
    const files = example();
    files.set("qualification.yaml", EXAMPLE_PACKAGE["qualification.yaml"]!);
    expect(codes(files)).toEqual(["package_type"]);
  });
});

describe("short-course validation", () => {
  it("needs course.yaml with an SC- id, a title and final exam settings", () => {
    expect(codes(withFile("course.yaml", COURSE.replace("SC-customer-service-basics", "Customer Service")))).toContain("course");
    expect(codes(withFile("course.yaml", COURSE.replace(/title: .*\n/, "")))).toContain("course");
    expect(codes(withFile("course.yaml", COURSE.replace(/final_exam:[\s\S]*/, "")))).toContain("final_exam");
    expect(codes(withFile("course.yaml", COURSE.replace("pass_mark_percent: 70", "pass_mark_percent: 170")))).toContain("final_exam");
    expect(codes(withFile("questions/final-exam.csv", null))).toContain("missing_file");
  });

  it("uses default pass mark and attempts when they are left out", () => {
    const { pkg } = parsePackage(withFile("course.yaml", COURSE.replace("  pass_mark_percent: 70\n  max_attempts: 3\n", "")));
    expect(pkg!.finalExam).toMatchObject({ passMarkPercent: 70, maxAttempts: 3 });
  });

  it("checks lesson ids, listed files and required front matter", () => {
    const l1 = "modules/01-welcoming-customers/01-who-is-a-customer.md";
    expect(codes(withFile(l1, SHORT_EXAMPLE_PACKAGE[l1]!.replace("id: M01-L01", "id: M02-L01")))).toContain("section");
    expect(codes(withFile(l1, SHORT_EXAMPLE_PACKAGE[l1]!.replace("estimated_minutes: 8", "estimated_minutes: 0")))).toContain("front_matter");
    expect(codes(withFile("modules/01-welcoming-customers/03-extra.md", "---\nid: M01-L03\ntitle: X\nestimated_minutes: 5\n---\n\nText\n"))).toContain("unlisted_section_file");
    expect(codes(withFile("modules/01-welcoming-customers/module.yaml", "id: M1\ntitle: X\nlessons: []\n"))).toContain("module");
  });

  it("lesson checks have exactly one correct answer; every lesson needs one", () => {
    expect(codes(withFile("questions/lesson-checks.csv", CHECKS.replace("Anyone who uses what you offer,Only people who pay cash,Only people you know,,,a", "Anyone who uses what you offer,Only people who pay cash,Only people you know,,,a;b")))).toContain("correct");
    const noL02 = CHECKS.split("\n").filter((l) => !l.startsWith("M01-L02-")).join("\n");
    expect(errors(withFile("questions/lesson-checks.csv", noL02)).map((f) => [f.code, f.where])).toContainEqual(["check_pool", "M01-L02"]);
  });

  it("final-exam questions: single or multi only, multi needs two or more right answers and one wrong", () => {
    expect(codes(withFile("questions/final-exam.csv", EXAM.replace("M01-E001,M01,single", "M01-E001,M01,short_answer")))).toContain("question");
    expect(codes(withFile("questions/final-exam.csv", EXAM.replace(',"a;b",', ",a,").replace(",a;b,", ",a,")))).toContain("correct");
    expect(codes(withFile("questions/final-exam.csv", EXAM.replace("A person using your free Wi-Fi,Nobody who doesn't pay,Only regulars,,,a", "A person using your free Wi-Fi,Nobody who doesn't pay,Only regulars,,,a;b")))).toContain("correct");
    expect(codes(withFile("questions/final-exam.csv", EXAM.replace("M01-E001,M01", "M01-E001,M09")))).toContain("question");
  });

  it("the bank must hold the paper; under twice the paper is a warning", () => {
    expect(codes(withFile("course.yaml", COURSE.replace("questions: 6", "questions: 13")))).toContain("exam_bank");
    const { findings } = parsePackage(withFile("course.yaml", COURSE.replace("questions: 6", "questions: 8")));
    expect(findings.filter((f) => f.level === "warning").map((f) => f.code)).toContain("exam_bank");
  });

  it("warns about files that aren't part of the format", () => {
    const { findings } = parsePackage(withFile("notes.csv", "a,b\n"));
    expect(findings.find((f) => f.code === "unused_file")?.level).toBe("warning");
  });

  it("the text report describes the short course and never prints question text", () => {
    const { pkg, findings } = parsePackage(example());
    const text = formatReport({ mode: "dry-run", dir: "x", pkg, findings, traceability: [] });
    expect(text).toContain("Short course SC-customer-service-basics");
    expect(text).toContain("Final exam: 6 questions (M01 3, M02 3), pass mark 70%, 3 attempts, no time limit");
    expect(text).not.toContain("Traceability");
    expect(text).not.toContain("Who is a customer?");
  });
});

describe("allocateExam", () => {
  it("splits in proportion, adds up to the paper, never over a bank", () => {
    expect(allocateExam(20, [{ moduleRef: "M01", size: 30 }, { moduleRef: "M02", size: 10 }])).toEqual([{ moduleRef: "M01", count: 15 }, { moduleRef: "M02", count: 5 }]);
    expect(allocateExam(10, [{ moduleRef: "M01", size: 7 }, { moduleRef: "M02", size: 7 }, { moduleRef: "M03", size: 7 }]).reduce((s, r) => s + r.count, 0)).toBe(10);
    expect(allocateExam(5, [{ moduleRef: "M01", size: 2 }, { moduleRef: "M02", size: 0 }, { moduleRef: "M03", size: 3 }])).toEqual([{ moduleRef: "M01", count: 2 }, { moduleRef: "M03", count: 3 }]);
    for (const r of allocateExam(9, [{ moduleRef: "M01", size: 1 }, { moduleRef: "M02", size: 20 }])) expect(r.count).toBeLessThanOrEqual(r.moduleRef === "M01" ? 1 : 20);
  });
});

// ---------------------------------------------------------------------------
// Import (database)
// ---------------------------------------------------------------------------

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t?.teardown();
});

async function admin(): Promise<AccessContext> {
  const u = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
  return (await actorFor(makeCtx(t.db), u.id)).actor;
}

async function runImport(files: PackageFiles, actor: AccessContext, options?: { dryRun?: boolean }) {
  const { pkg, findings } = parsePackage(files);
  return importPackage(makeCtx(t.db), actor, pkg!, findings, options);
}

describe("short-course import", () => {
  let a: AccessContext;
  beforeAll(async () => {
    a = await admin();
  });

  it("the runner lists the short-course steps and summarises the exam", async () => {
    const zipped: Record<string, string> = {};
    for (const [k, v] of Object.entries(SHORT_EXAMPLE_PACKAGE)) zipped[`${SHORT_EXAMPLE_FOLDER}/${k}`] = v;
    const events: ImportProgress[] = [];
    const state = await runPackageImport(makeCtx(t.db), a, zipOf(zipped), "check", (p) => events.push(p));
    expect(events.find((e) => e.step === "read" && e.status === "done")?.kind).toBe("short_course");
    const finished = new Set(events.filter((e) => e.status === "done").map((e) => e.step));
    for (const s of SHORT_COURSE_STEPS) expect(finished.has(s.id)).toBe(true);
    expect(state).toMatchObject({
      stage: "checked",
      summary: { kind: "short_course", ref: "SC-customer-service-basics", curriculumCode: null, nqfLevel: null, finalExam: { questions: 6, bank: 12, passMarkPercent: 70, maxAttempts: 3 } },
      counts: { finalExam: { created: 1 }, openCohort: { created: 1 } },
    });
  });

  it("imports a draft short course with its final exam, open cohort and namespaced question ids", async () => {
    const r = await runImport(example(), a);
    const [q] = await t.db.select().from(qualifications).where(eq(qualifications.id, r.qualificationId));
    expect(q).toMatchObject({ kind: "short_course", curriculumCode: null, nqfLevel: null, status: "draft", summary: "Welcome customers, listen well and handle complaints calmly." });
    const mods = await t.db.select().from(modules).where(eq(modules.qualificationId, q!.id));
    expect(mods.map((m) => [m.externalRef, m.credits])).toEqual(expect.arrayContaining([["M01", null], ["M02", null]]));
    const comps = await t.db.select().from(curriculumComponents).where(eq(curriculumComponents.qualificationId, q!.id));
    expect(comps.map((c) => c.componentRef).sort()).toEqual(["M01", "M02"]);
    const lessonRows = await t.db.select().from(sections).where(inArray(sections.moduleId, mods.map((m) => m.id)));
    expect(lessonRows).toHaveLength(4);

    const qs = await t.db.select().from(questions).where(sql`${questions.externalRef} like 'SC-customer-service-basics/%'`);
    expect(qs).toHaveLength(24);
    const [multi] = await t.db
      .select({ type: questionVersions.type })
      .from(questions)
      .innerJoin(questionVersions, eq(questionVersions.id, questions.currentVersionId))
      .where(eq(questions.externalRef, "SC-customer-service-basics/M01-E003"));
    expect(multi!.type).toBe("multi");

    const lastModule = mods.find((m) => m.externalRef === "M02")!;
    const [bp] = await t.db.select().from(assessmentBlueprints).where(eq(assessmentBlueprints.moduleId, lastModule.id));
    expect(bp).toMatchObject({ kind: "final", passMarkPercent: 70, maxAttempts: 3, inPersonOnly: false, showAnswers: false, status: "draft", timeLimitMinutes: null });
    const rules = await t.db.select().from(blueprintRules).where(eq(blueprintRules.blueprintId, bp!.id));
    expect(rules.map((x) => [x.curriculumComponentRef, x.questionCount]).sort()).toEqual([["M01", 3], ["M02", 3]]);
    const open = await t.db.select().from(cohorts).where(and(eq(cohorts.qualificationId, q!.id), eq(cohorts.openEnrolment, true)));
    expect(open).toHaveLength(1);
    expect(open[0]!.endsOn).toBeNull();
  });

  it("re-importing changes nothing; a changed draft exam is updated in place", async () => {
    const again = await runImport(example(), a);
    expect(again.counts.finalExam).toEqual({ created: 0, updated: 0, unchanged: 1 });
    expect(again.counts.openCohort).toEqual({ created: 0, updated: 0, unchanged: 1 });
    expect(again.counts.questions.created).toBe(0);
    const changed = await runImport(withFile("course.yaml", COURSE.replace("pass_mark_percent: 70", "pass_mark_percent: 80")), a);
    expect(changed.counts.finalExam.updated).toBe(1);
    const [bp] = await t.db.select().from(assessmentBlueprints).where(sql`${assessmentBlueprints.kind}::text = 'final'`);
    expect(bp!.passMarkPercent).toBe(80);
  });

  it("a published exam is not changed by a re-import", async () => {
    await t.db.update(assessmentBlueprints).set({ status: "published", publishedAt: new Date() }).where(sql`${assessmentBlueprints.kind}::text = 'final'`);
    const r = await runImport(withFile("course.yaml", COURSE.replace("pass_mark_percent: 70", "pass_mark_percent: 60")), a);
    expect(r.counts.finalExam.unchanged).toBe(1);
    expect(r.findings.map((f) => f.code)).toContain("exam_frozen");
  });

  it("a second short course reuses the same lesson and question ids without clashing", async () => {
    const other = example();
    other.set("course.yaml", COURSE.replace("SC-customer-service-basics", "SC-other-course").replace('"Customer Service Basics"', '"Other course"'));
    const r = await runImport(other, a);
    expect(r.counts.questions.created).toBe(24);
    expect(r.counts.qualification.created).toBe(1);
  });

  it("refuses to update a course of the other kind", async () => {
    await t.db.insert(qualifications).values({ title: "Fake programme", curriculumCode: "FAKE-1", nqfLevel: 4, externalRef: "SC-clash" });
    const files = withFile("course.yaml", COURSE.replace("SC-customer-service-basics", "SC-clash"));
    await expect(runImport(files, a, { dryRun: true })).rejects.toBeInstanceOf(ImportError);
  });
});

describe("short-course sign-off", () => {
  let a: AccessContext;
  let courseId: string;
  beforeAll(async () => {
    a = await admin();
    const files = example();
    files.set("course.yaml", COURSE.replace("SC-customer-service-basics", "SC-sign-off").replace('"Customer Service Basics"', '"Sign-off course"'));
    courseId = (await runImport(files, a)).qualificationId;
  });

  const courseQuestions = () => t.db.select().from(questions).where(sql`${questions.externalRef} like 'SC-sign-off/%'`);

  it("assessors and moderators can't approve short-course items one by one", async () => {
    const u = await makeUser(t.db, { roles: ["assessor"], passkeys: 1 });
    const assessor = (await actorFor(makeCtx(t.db), u.id)).actor;
    const [q] = await courseQuestions();
    await expect(
      recordReview(makeCtx(t.db), assessor, { type: "question_version", targetId: q!.currentVersionId!, stage: "assessor", outcome: "approved" }),
    ).rejects.toBeInstanceOf(ApprovalError);
    await expect(approveShortCourse(makeCtx(t.db), assessor, courseId)).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("one SDP admin approves the whole course, checks its notes and opens the final exam", async () => {
    const before = await shortCourseReviewState(makeCtx(t.db), a, courseId);
    expect(before).toEqual({ pending: 28, openNotes: 1, examOpen: false });

    const r = await approveShortCourse(makeCtx(t.db), a, courseId);
    expect(r).toEqual({ approved: 28, notesChecked: 1, examOpened: true, examProblems: [] });
    expect((await courseQuestions()).every((q) => q.status === "active")).toBe(true);
    const mods = await t.db.select({ id: modules.id }).from(modules).where(eq(modules.qualificationId, courseId));
    const texts = await t.db
      .select({ status: contentItems.status })
      .from(contentItems)
      .innerJoin(sections, eq(sections.id, contentItems.sectionId))
      .where(inArray(sections.moduleId, mods.map((m) => m.id)));
    expect(texts.map((x) => x.status)).toEqual(["published", "published", "published", "published"]);
    const open = await t.db.select().from(reviewFlags).where(and(eq(reviewFlags.status, "open"), inArray(reviewFlags.targetId, (await t.db.select({ id: sections.id }).from(sections).where(inArray(sections.moduleId, mods.map((m) => m.id)))).map((x) => x.id))));
    expect(open).toEqual([]);

    const [bp] = await t.db.select().from(assessmentBlueprints).where(and(inArray(assessmentBlueprints.moduleId, mods.map((m) => m.id)), sql`${assessmentBlueprints.kind}::text = 'final'`));
    expect(bp!.status).toBe("published");
    const sched = await t.db.select().from(assessmentSchedules).where(eq(assessmentSchedules.blueprintId, bp!.id));
    expect(sched).toHaveLength(1);
    expect(sched[0]!.closesAt.getUTCFullYear()).toBe(2100);
  });

  it("approving again does nothing new; a re-import's change waits for the next approval", async () => {
    expect(await approveShortCourse(makeCtx(t.db), a, courseId)).toMatchObject({ approved: 0, notesChecked: 0, examOpened: true });
    const files = example();
    files.set("course.yaml", COURSE.replace("SC-customer-service-basics", "SC-sign-off").replace('"Customer Service Basics"', '"Sign-off course"'));
    files.set("questions/final-exam.csv", EXAM.replace("Which of these is a customer?", "Which of these people is a customer?"));
    await runImport(files, a);
    expect((await shortCourseReviewState(makeCtx(t.db), a, courseId)).pending).toBe(1);
    expect(await approveShortCourse(makeCtx(t.db), a, courseId)).toMatchObject({ approved: 1, examOpened: true });
    const sched = await t.db.select().from(assessmentSchedules).innerJoin(assessmentBlueprints, eq(assessmentBlueprints.id, assessmentSchedules.blueprintId)).innerJoin(modules, eq(modules.id, assessmentBlueprints.moduleId)).where(eq(modules.qualificationId, courseId));
    expect(sched).toHaveLength(1);
  });
});
