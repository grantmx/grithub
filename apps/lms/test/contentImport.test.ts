import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  auditLog,
  cohorts,
  contentItems,
  curriculumComponents,
  practicalBriefs,
  questionVersions,
  questions,
  reviewFlags,
  sectionMediaScripts,
  sections,
} from "db";
import type { AccessContext } from "@/lib/access";
import { computeTraceability, diffTraceability, type PackageFiles, parsePackage, traceInputFromPackage } from "@/lib/contentImport/parse";
import { zipSync } from "fflate";
import { EXAMPLE_FOLDER, EXAMPLE_PACKAGE } from "@/lib/contentImport/examplePackage";
import { MAX_ZIP_ENTRIES, readPackageZip } from "@/lib/contentImport/files";
import { formatReport } from "@/lib/contentImport/report";
import { sanitiseBody } from "@/lib/contentImport/text";
import { AccessDeniedError } from "@/lib/server/auth";
import { ApprovalError, pendingReviews, recordReview, resolveReviewFlag, reviewFlagsFor } from "@/lib/server/contentApproval";
import { ImportError, actorContextForCli, importPackage } from "@/lib/server/contentImport";
import { runPackageImport } from "@/lib/server/contentImportRun";
import { IMPORT_STEPS, type ImportProgress } from "@/lib/contentImport/steps";
import { getSectionPage } from "@/lib/server/learning";
import { getCheckView } from "@/lib/server/sectionCheck";
import { bankRows, checkRows, questionCsv, section1, syntheticPackage } from "./contentImportFixture";
import { actorFor, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

const parse = (files: PackageFiles) => parsePackage(files);
const errorsOf = (files: PackageFiles) => parse(files).findings.filter((f) => f.level === "error");
const codes = (files: PackageFiles) => errorsOf(files).map((f) => f.code);

// ---------------------------------------------------------------------------
// Upload from the LMS: zip reader (pure)
// ---------------------------------------------------------------------------

const enc = new TextEncoder();
const zipOf = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, enc.encode(v)])));

describe("example package on the Import a course page", () => {
  it("passes the importer's check with no errors, warnings or traceability differences", () => {
    const zipped: Record<string, string> = {};
    for (const [k, v] of Object.entries(EXAMPLE_PACKAGE)) zipped[`${EXAMPLE_FOLDER}/${k}`] = v;
    zipped[`${EXAMPLE_FOLDER}/PACKAGE-SPEC.md`] = "# spec";
    const read = readPackageZip(zipOf(zipped));
    const { pkg, findings } = parsePackage(read.files);
    const problems = [...read.findings, ...findings].filter((f) => f.level !== "info");
    expect(problems).toEqual([]);
    expect(pkg!.sections).toHaveLength(2);
    expect(pkg!.briefs[0]!.variants.map((v) => v.label)).toEqual(["A", "B"]);
    expect(diffTraceability(computeTraceability(traceInputFromPackage(pkg!)), pkg!.matrix!)).toEqual([]);
  });
});

describe("content package zip upload", () => {
  it("reads a zipped folder exactly like the folder itself, dropping the top folder, __MACOSX and hidden files", () => {
    const pkg = syntheticPackage();
    const zipped: Record<string, string> = {};
    for (const [k, v] of pkg) zipped[`SP-000001-fake/${k}`] = v;
    zipped["SP-000001-fake/.DS_Store"] = "x";
    const withMac = { ...zipped, "__MACOSX/SP-000001-fake/._qualification.yaml": "x" };
    const read = readPackageZip(zipOf(withMac));
    expect([...read.files.keys()].sort()).toEqual([...pkg.keys()].sort());
    for (const [k, v] of pkg) expect(read.files.get(k)).toBe(v);
    expect(read.findings.filter((f) => f.level === "error")).toEqual([]);
    expect(parsePackage(read.files).findings.filter((f) => f.level === "error")).toEqual([]);
  });

  it("reads a zip whose files sit at the top level", () => {
    const pkg = syntheticPackage();
    const read = readPackageZip(zipOf(Object.fromEntries(pkg)));
    expect(read.files.size).toBe(pkg.size);
  });

  it("refuses paths outside the package, too many entries and files that aren't zips", () => {
    expect(readPackageZip(zipOf({ "../evil.md": "x" })).findings[0]?.code).toBe("unsafe_path");
    expect(readPackageZip(zipOf({ "a/../../evil.md": "x" })).findings[0]?.code).toBe("unsafe_path");
    const many: Record<string, string> = {};
    for (let i = 0; i <= MAX_ZIP_ENTRIES; i++) many[`p/f${i}.md`] = "x";
    expect(readPackageZip(zipOf(many)).findings[0]?.code).toBe("zip_too_many");
    expect(readPackageZip(enc.encode("not a zip")).findings[0]?.code).toBe("bad_zip");
    expect(readPackageZip(zipOf({})).findings[0]?.code).toBe("empty_zip");
  });
});

// ---------------------------------------------------------------------------
// Validation (pure)
// ---------------------------------------------------------------------------

describe("content package validation", () => {
  it("accepts the synthetic package and counts everything", () => {
    const { pkg, findings } = parse(syntheticPackage());
    expect(findings.filter((f) => f.level === "error")).toEqual([]);
    expect(pkg!.components).toHaveLength(6);
    expect(pkg!.sections.map((s) => s.ref)).toEqual(["KM-01-S01", "KM-01-S02"]);
    expect(pkg!.questions.filter((q) => q.kind === "check")).toHaveLength(6);
    expect(pkg!.questions.filter((q) => q.kind === "bank")).toHaveLength(2);
    expect(pkg!.briefs[0]!.variants.map((v) => v.label)).toEqual(["A", "B"]);
    expect(pkg!.briefs[0]!.criteria.map((c) => c.code)).toEqual(["1", "2"]);
  });

  it("reports an unknown component id", () => {
    const f = syntheticPackage();
    f.set("modules/01-fake/sections/01-one.md", section1.replace("- KM-01-KT01-KT0102", "- KM-01-KT99-KT9999"));
    expect(errorsOf(f).some((e) => e.code === "unknown_component" && e.message.includes("KM-01-KT99-KT9999"))).toBe(true);
  });

  it("reports decimals in fields stored as whole numbers (the database would refuse them)", () => {
    const topic = (f: PackageFiles, from: string, to: string) => {
      f.set("modules/01-fake/module.yaml", f.get("modules/01-fake/module.yaml")!.replace(from, to));
    };
    const f = syntheticPackage();
    topic(f, "weight_percent: 100", "weight_percent: 4.5");
    f.set("modules/01-fake/sections/01-one.md", section1.replace("estimated_minutes: 5", "estimated_minutes: 5.5"));
    f.set("qualification.yaml", f.get("qualification.yaml")!.replace("credits: 6}", "credits: 6.5}"));
    const messages = errorsOf(f).map((e) => e.message);
    expect(messages.some((m) => m.includes("weight_percent 4.5 must be a whole number"))).toBe(true);
    expect(messages.some((m) => m.includes("credits 6.5 must be a whole number"))).toBe(true);
    expect(messages.some((m) => m.includes("estimated_minutes 5.5 must be a whole number"))).toBe(true);
  });

  it("reports a correct answer that is not one of the options", () => {
    const f = syntheticPackage();
    const rows = checkRows();
    rows[0]!.correct = "d"; // option d is empty
    f.set("question-bank/section-checks.csv", questionCsv(rows));
    expect(codes(f)).toContain("correct");
  });

  it("reports a missing section file and an unlisted one", () => {
    const f = syntheticPackage();
    f.delete("modules/01-fake/sections/02-two.md");
    expect(codes(f)).toContain("missing_section_file");
    const g = syntheticPackage();
    g.set("modules/01-fake/sections/03-extra.md", section1.replace("KM-01-S01", "KM-01-S03"));
    expect(codes(g)).toContain("unlisted_section_file");
  });

  it("reports duplicate question ids", () => {
    const f = syntheticPackage();
    f.set("question-bank/assessment-bank.csv", questionCsv([...bankRows(), bankRows()[0]!]));
    expect(codes(f)).toContain("duplicate_id");
  });

  it("checks option counts, pinned options and required front matter", () => {
    const f = syntheticPackage();
    const rows = bankRows();
    rows[0]!.option_c = "";
    rows[1]!.pinned_options = "e";
    f.set("question-bank/assessment-bank.csv", questionCsv(rows));
    expect(codes(f)).toEqual(expect.arrayContaining(["options", "pinned"]));
    const g = syntheticPackage();
    g.set("modules/01-fake/sections/02-two.md", (g.get("modules/01-fake/sections/02-two.md") ?? "").replace(/audio_script: .*\n/, ""));
    expect(errorsOf(g).some((e) => e.code === "front_matter" && e.message.includes("audio_script"))).toBe(true);
  });

  it("pins 'All of the above' to the last position", () => {
    const { pkg } = parse(syntheticPackage());
    const b2 = pkg!.questions.find((q) => q.ref === "KM-01-B002")!;
    expect(b2.options.map((o) => o.pinned)).toEqual([null, null, null, -1]);
  });

  it("reports modules not built as gaps, not errors", () => {
    const { findings } = parse(syntheticPackage());
    const gap = findings.find((f) => f.code === "gap");
    expect(gap).toMatchObject({ level: "info", where: "PM-01" });
  });

  it("warns about thin assessment banks and lists components with none", () => {
    const { findings } = parse(syntheticPackage());
    expect(findings.find((f) => f.code === "bank_thin")?.level).toBe("warning");
    expect(findings.filter((f) => f.code === "bank_none").map((f) => f.where)).toEqual(["KM-01-KT01-KT0103"]);
  });

  it("imports TODO values as empty and lists them", () => {
    const { pkg } = parse(syntheticPackage());
    expect(pkg!.qualification.saqaId).toBeNull();
    expect(pkg!.qualification.todos).toEqual(expect.arrayContaining(["saqa_id", "sdp_confirmed.sdp_name"]));
    expect(pkg!.briefs[0]!.todos).toContain("suggested_time");
  });

  it("finds personal data without echoing it", () => {
    const f = syntheticPackage();
    f.set("review-report.md", "Contact jane.learner@gmail.com or 082 555 1234.");
    const found = errorsOf(f).filter((e) => e.code === "personal_data");
    expect(found).toHaveLength(2);
    expect(JSON.stringify(found)).not.toContain("jane.learner");
    expect(JSON.stringify(found)).not.toContain("555");
  });

  it("rejects raw HTML and scripts outside code, but keeps code blocks", () => {
    const ok = sanitiseBody(section1.split("---\n").slice(2).join("---\n"), "x", { title: "Fake section one" });
    expect(ok.findings.filter((f) => f.level === "error")).toEqual([]);
    expect(ok.text).toContain("<script>");
    const bad = sanitiseBody("Text <script>alert(1)</script>\n\n<div>hi</div>\n", "x");
    expect(bad.findings.map((f) => f.code)).toEqual(expect.arrayContaining(["unsafe_html", "raw_html"]));
    const img = sanitiseBody("![](/a.png)\n\n![x](data:image/png;base64,AAAA)\n", "x");
    expect(img.findings.map((f) => f.code)).toEqual(expect.arrayContaining(["image", "embedded_media"]));
    expect(sanitiseBody("JavaScript: syntax and on = off\n", "x").findings).toEqual([]);
  });

  it("turns ADDED comments into review flags and strips them from learner text", () => {
    const { pkg } = parse(syntheticPackage());
    const s1 = pkg!.sections[0]!;
    expect(s1.body).not.toMatch(/ADDED|<!--/);
    expect(s1.body).not.toMatch(/^# /m);
    expect(pkg!.flags).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ targetType: "section", targetRef: "KM-01-S01", source: "inline_comment", note: "needs subject-matter check: the fake example below." }),
        expect.objectContaining({ targetType: "section", targetRef: "KM-01-S02", source: "added_log" }),
        expect.objectContaining({ targetType: "practical_brief", targetRef: "PM-01-PS01-BRIEF", source: "inline_comment" }),
      ]),
    );
    expect(pkg!.briefs[0]!.instructions).not.toMatch(/ADDED|<!--/);
  });

  it("recomputes traceability and reports differences from the matrix", () => {
    const f = syntheticPackage();
    f.set("traceability-matrix.csv", (f.get("traceability-matrix.csv") ?? "").replace("KM-01-B002", "KM-01-B999"));
    const { pkg } = parse(f);
    const diffs = diffTraceability(computeTraceability(traceInputFromPackage(pkg!)), pkg!.matrix!);
    expect(diffs).toEqual(expect.arrayContaining([expect.objectContaining({ component: "KM-01-KT01-KT0102", column: "bank", missingFromMatrix: ["KM-01-B002"], extraInMatrix: ["KM-01-B999"] })]));
  });

  it("never prints question text or answers in the report", () => {
    const { pkg, findings } = parse(syntheticPackage());
    const text = formatReport({ mode: "dry-run", dir: "fake", pkg, findings, traceability: [] });
    expect(text).not.toMatch(/Fake check stem|Right answer|SECRET-EXPLANATION|SECRET-EXPECTED/);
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

async function staff(role: "sdp_admin" | "assessor" | "moderator"): Promise<AccessContext> {
  const ctx = makeCtx(t.db);
  const u = await makeUser(t.db, { roles: [role], passkeys: 1 });
  return (await actorFor(ctx, u.id)).actor;
}

async function runImport(files: PackageFiles, actor: AccessContext, options?: { dryRun?: boolean }) {
  const { pkg, findings } = parsePackage(files);
  return importPackage(makeCtx(t.db), actor, pkg!, findings, options);
}

describe("content import", () => {
  let admin: AccessContext;
  beforeAll(async () => {
    admin = await staff("sdp_admin");
  });

  it("finds the CLI actor by sign-in email (any case) or by user id", async () => {
    const [row] = await t.sql<{ email: string }[]>`SELECT email FROM users WHERE id = ${admin.userId}`;
    const byEmail = await actorContextForCli(t.db, row!.email.toUpperCase());
    expect(byEmail.userId).toBe(admin.userId);
    expect(byEmail.roles.has("sdp_admin")).toBe(true);
    expect((await actorContextForCli(t.db, admin.userId)).userId).toBe(admin.userId);
    await expect(actorContextForCli(t.db, "nobody@example.invalid")).rejects.toBeInstanceOf(ImportError);
    await expect(actorContextForCli(t.db, "not an email")).rejects.toBeInstanceOf(ImportError);
  });

  it("lets SDP admins import, nobody else (not assessors), and only with a passkey", async () => {
    const moderator = await staff("moderator");
    await expect(runImport(syntheticPackage(), moderator)).rejects.toBeInstanceOf(AccessDeniedError);
    const reviewer = await staff("assessor");
    await expect(runImport(syntheticPackage(), reviewer, { dryRun: true })).rejects.toBeInstanceOf(AccessDeniedError);
    const learner = await makeUser(t.db, { roles: [], passkeys: 1 });
    const learnerActor = (await actorFor(makeCtx(t.db), learner.id)).actor;
    await expect(runImport(syntheticPackage(), learnerActor)).rejects.toBeInstanceOf(AccessDeniedError);
    const sdpAdmin = await staff("sdp_admin");
    await expect(runImport(syntheticPackage(), { ...sdpAdmin, activePasskeys: 0 }, { dryRun: true })).rejects.toBeInstanceOf(AccessDeniedError);
    // Allowed: a dry run, so the import tests below still start from an empty database.
    await expect(runImport(syntheticPackage(), sdpAdmin, { dryRun: true })).resolves.toMatchObject({ dryRun: true });
  });

  it("the Import a course runner reports every step in order and returns the check report", async () => {
    const zipped: Record<string, string> = {};
    for (const [k, v] of syntheticPackage()) zipped[`SP-000001-fake/${k}`] = v;
    const events: ImportProgress[] = [];
    const state = await runPackageImport(makeCtx(t.db), admin, zipOf(zipped), "check", (p) => events.push(p));
    expect(state).toMatchObject({ stage: "checked", existing: null, summary: { ref: "SP-000001" } });
    const finished = events.filter((e) => e.status === "done").map((e) => e.step);
    expect(finished).toEqual(IMPORT_STEPS.map((s) => s.id));
    expect(events.find((e) => e.step === "questions" && e.status === "done")).toMatchObject({ done: 8, total: 8 });
    // A broken package stops after reading: no database work.
    const broken = { ...zipped };
    delete broken["SP-000001-fake/qualification.yaml"];
    const steps: string[] = [];
    const bad = await runPackageImport(makeCtx(t.db), admin, zipOf(broken), "check", (p) => steps.push(p.step));
    expect(bad.stage).toBe("checked");
    expect(new Set(steps)).toEqual(new Set(["read"]));
    await expect(runPackageImport(makeCtx(t.db), admin, zipOf(broken), "import", () => {})).resolves.toMatchObject({ stage: "upload" });
  });

  it("dry run: reports what a new import would do and writes nothing", async () => {
    const count = async () =>
      t.sql`SELECT (SELECT count(*) FROM qualifications) q, (SELECT count(*) FROM questions) qs, (SELECT count(*) FROM content_items) c, (SELECT count(*) FROM review_flags) f, (SELECT count(*) FROM audit_log WHERE action = 'content.import.completed') a`;
    const before = await count();
    const dry = await runImport(syntheticPackage(), admin, { dryRun: true });
    expect(await count()).toEqual(before);
    expect(dry.dryRun).toBe(true);
    expect(dry.existing).toBeNull();
    expect(dry.counts.sections.created).toBe(2);
    expect(dry.counts.questions.created).toBe(8);
    expect(dry.counts.flagsCreated).toBe(3);
  });

  it("refuses a package with validation errors and writes nothing", async () => {
    const f = syntheticPackage();
    f.delete("modules/01-fake/sections/02-two.md");
    f.set("qualification.yaml", (f.get("qualification.yaml") ?? "").replace("SP-000001", "SP-BROKEN"));
    await expect(runImport(f, admin)).rejects.toBeInstanceOf(ImportError);
    const rows = await t.sql`SELECT 1 FROM qualifications WHERE external_ref = 'SP-BROKEN'`;
    expect(rows).toHaveLength(0);
  });

  it("imports everything as draft, with flags, scripts and an audit entry without question text", async () => {
    const result = await runImport(syntheticPackage(), admin);
    expect(result.counts.components.created).toBe(6);
    expect(result.counts.sections.created).toBe(2);
    expect(result.counts.questions.created).toBe(8);
    expect(result.counts.briefs.created).toBe(1);
    expect(result.counts.briefVariants).toBe(2);
    expect(result.counts.flagsCreated).toBe(3);
    // The synthetic matrix lists two element rows; those must match exactly.
    expect(result.traceability.filter((d) => ["KM-01-KT01-KT0101", "KM-01-KT01-KT0102"].includes(d.component))).toEqual([]);
    // KT0103 is covered in the data but missing from the matrix: reported, not hidden.
    expect(result.traceability).toEqual(expect.arrayContaining([expect.objectContaining({ component: "KM-01-KT01-KT0103", column: "sections", missingFromMatrix: ["KM-01-S02"] })]));

    const qs = await t.db.select({ status: questions.status }).from(questions).where(eq(questions.tenantId, questions.tenantId));
    expect(new Set(qs.map((q) => q.status))).toEqual(new Set(["draft"]));
    const items = await t.db.select().from(contentItems);
    expect(items.every((i) => i.status === "draft")).toBe(true);
    const [brief] = await t.db.select().from(practicalBriefs).where(eq(practicalBriefs.externalRef, "PM-01-PS01-BRIEF"));
    expect(brief!.status).toBe("draft");
    expect(brief!.markingGuide).toContain("SECRET-EXPECTED-RESULT");
    const [topic] = await t.db.select().from(curriculumComponents).where(eq(curriculumComponents.componentRef, "KM-01-KT01"));
    expect(topic!.weightPercent).toBe(100);
    const scripts = await t.db.select().from(sectionMediaScripts);
    expect(scripts.map((s) => s.kind).sort()).toEqual(["audio", "audio", "video"]);

    const [audit] = await t.db.select().from(auditLog).where(eq(auditLog.action, "content.import.completed"));
    expect(audit!.actorId).toBe(admin.userId);
    expect(audit!.after).toMatchObject({ packageHash: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(JSON.stringify(audit!.after)).not.toMatch(/Fake check stem|Right answer|SECRET/);
  });

  it("dry run on a re-import names the existing course and counts it as unchanged", async () => {
    const dry = await runImport(syntheticPackage(), admin, { dryRun: true });
    expect(dry.existing).toMatchObject({ status: "draft", archived: false });
    expect(dry.qualificationId).toBe(dry.existing!.qualificationId);
    expect(dry.counts.qualification).toMatchObject({ created: 0, unchanged: 1 });
    expect(dry.counts.questions).toMatchObject({ created: 0, updated: 0, newVersions: 0 });
  });

  it("is idempotent: a second run changes nothing and duplicates nothing", async () => {
    const before = await t.sql`SELECT (SELECT count(*) FROM questions) q, (SELECT count(*) FROM question_versions) v, (SELECT count(*) FROM content_items) c, (SELECT count(*) FROM review_flags) f, (SELECT count(*) FROM curriculum_components) k, (SELECT count(*) FROM brief_variants) bv`;
    const again = await runImport(syntheticPackage(), admin);
    const after = await t.sql`SELECT (SELECT count(*) FROM questions) q, (SELECT count(*) FROM question_versions) v, (SELECT count(*) FROM content_items) c, (SELECT count(*) FROM review_flags) f, (SELECT count(*) FROM curriculum_components) k, (SELECT count(*) FROM brief_variants) bv`;
    expect(after).toEqual(before);
    expect(again.counts.questions).toMatchObject({ created: 0, updated: 0, newVersions: 0 });
    expect(again.counts.sectionTexts).toMatchObject({ created: 0, updated: 0, newVersions: 0 });
    expect(again.counts.flagsCreated).toBe(0);
    expect(again.counts.flagsExisting).toBe(3);
  });

  it("updates an unapproved draft question in place", async () => {
    const f = syntheticPackage();
    const rows = bankRows();
    rows[0]!.stem = "Fake bank stem one, reworded?";
    f.set("question-bank/assessment-bank.csv", questionCsv(rows));
    const r = await runImport(f, admin);
    expect(r.counts.questions.updated).toBe(1);
    const [q] = await t.db.select().from(questions).where(eq(questions.externalRef, "KM-01-B001"));
    const versions = await t.db.select().from(questionVersions).where(eq(questionVersions.questionId, q!.id));
    expect(versions).toHaveLength(1);
    expect(versions[0]!.stem).toBe("Fake bank stem one, reworded?");
  });

  describe("approval workflow after import", () => {
    let assessor: AccessContext;
    let moderator: AccessContext;
    beforeAll(async () => {
      assessor = await staff("assessor");
      moderator = await staff("moderator");
    });

    const currentVersion = async (ref: string) => {
      const [q] = await t.db.select().from(questions).where(eq(questions.externalRef, ref));
      return q!;
    };

    it("needs the assessor first, then a different moderator, and then serves the version", async () => {
      const q = await currentVersion("KM-01-S01-Q01");
      const ctx = makeCtx(t.db);
      await expect(recordReview(ctx, moderator, { type: "question_version", targetId: q.currentVersionId!, stage: "moderator", outcome: "approved" })).rejects.toBeInstanceOf(ApprovalError);
      await expect(recordReview(ctx, assessor, { type: "question_version", targetId: q.currentVersionId!, stage: "moderator", outcome: "approved" })).rejects.toBeInstanceOf(AccessDeniedError);
      await recordReview(ctx, assessor, { type: "question_version", targetId: q.currentVersionId!, stage: "assessor", outcome: "approved" });
      expect((await currentVersion("KM-01-S01-Q01")).status).toBe("draft");
      await recordReview(ctx, moderator, { type: "question_version", targetId: q.currentVersionId!, stage: "moderator", outcome: "approved" });
      expect((await currentVersion("KM-01-S01-Q01")).status).toBe("active");
    });

    it("re-importing a changed approved question creates a new version and keeps serving the approved one", async () => {
      const before = await currentVersion("KM-01-S01-Q01");
      const f = syntheticPackage();
      const rows = checkRows();
      rows[0]!.stem = "Fake check stem one, corrected?";
      f.set("question-bank/section-checks.csv", questionCsv(rows));
      const r = await runImport(f, admin);
      expect(r.counts.questions.newVersions).toBe(1);
      const after = await currentVersion("KM-01-S01-Q01");
      expect(after.currentVersionId).toBe(before.currentVersionId);
      expect(after.status).toBe("active");
      const versions = await t.db.select().from(questionVersions).where(eq(questionVersions.questionId, after.id));
      expect(versions.map((v) => v.versionNo).sort()).toEqual([1, 2]);
      const pending = await pendingReviews(makeCtx(t.db), assessor);
      expect(pending.some((p) => p.type === "question_version" && p.version === 2)).toBe(true);
    });

    it("publishes section text on moderator approval; a later change becomes a new draft version", async () => {
      const ctx = makeCtx(t.db);
      const [sec] = await t.db.select().from(sections).where(eq(sections.externalRef, "KM-01-S01"));
      const [item] = await t.db.select().from(contentItems).where(eq(contentItems.sectionId, sec!.id));
      // Reviewer notes on the section must be ticked off first (design.md §14, 2026-12-03).
      await expect(recordReview(ctx, assessor, { type: "content_item", targetId: item!.id, stage: "assessor", outcome: "approved" })).rejects.toMatchObject({ code: "flags" });
      for (const f of await reviewFlagsFor(ctx, assessor, { type: "section", id: sec!.id })) await resolveReviewFlag(ctx, assessor, f.id);
      await recordReview(ctx, assessor, { type: "content_item", targetId: item!.id, stage: "assessor", outcome: "approved" });
      await recordReview(ctx, moderator, { type: "content_item", targetId: item!.id, stage: "moderator", outcome: "approved" });
      expect((await t.db.select().from(contentItems).where(eq(contentItems.id, item!.id)))[0]!.status).toBe("published");

      const f = syntheticPackage();
      f.set("modules/01-fake/sections/01-one.md", section1.replace("More text.", "More text, revised."));
      const r = await runImport(f, admin);
      expect(r.counts.sectionTexts.newVersions).toBe(1);
      const all = await t.db.select().from(contentItems).where(eq(contentItems.sectionId, sec!.id));
      expect(all.map((i) => [i.version, i.status]).sort()).toEqual([[1, "published"], [2, "draft"]]);

      const v2 = all.find((i) => i.version === 2)!;
      await recordReview(ctx, assessor, { type: "content_item", targetId: v2.id, stage: "assessor", outcome: "approved" });
      await recordReview(ctx, moderator, { type: "content_item", targetId: v2.id, stage: "moderator", outcome: "approved" });
      const now = await t.db.select().from(contentItems).where(eq(contentItems.sectionId, sec!.id));
      expect(now.map((i) => [i.version, i.status]).sort()).toEqual([[1, "draft"], [2, "published"]]);
    });

    it("shows learners neither review notes nor answer keys", async () => {
      const ctx = makeCtx(t.db);
      // Approve the rest of section one's checks so the learner is served one.
      for (const ref of ["KM-01-S01-Q02", "KM-01-S01-Q03"]) {
        const q = await currentVersion(ref);
        await recordReview(ctx, assessor, { type: "question_version", targetId: q.currentVersionId!, stage: "assessor", outcome: "approved" });
        await recordReview(ctx, moderator, { type: "question_version", targetId: q.currentVersionId!, stage: "moderator", outcome: "approved" });
      }
      const [sec] = await t.db.select().from(sections).where(eq(sections.externalRef, "KM-01-S01"));
      const [qrow] = await t.sql<{ qualification_id: string }[]>`
        SELECT m.qualification_id FROM sections s JOIN modules m ON m.id = s.module_id WHERE s.id = ${sec!.id}`;
      const qualificationId = qrow!.qualification_id;
      const [cohort] = await t.db.insert(cohorts).values({ qualificationId, name: "Import cohort (fake)", startsOn: "2030-01-01", endsOn: "2030-12-31" }).returning();
      const learnerUser = await makeUser(t.db, { cohortId: cohort!.id });
      const { actor: learner } = await actorFor(ctx, learnerUser.id);

      const page = await getSectionPage(ctx, learner, sec!.id);
      const pageJson = JSON.stringify(page);
      expect(pageJson).not.toMatch(/ADDED|subject-matter|<!--/);
      expect(page.texts.length).toBe(1);

      const view = await getCheckView(ctx, learner, sec!.id);
      expect(view.state).toBe("question");
      const viewJson = JSON.stringify(view);
      expect(viewJson).not.toMatch(/SECRET-EXPLANATION|isCorrect|"correct"/);

      // Review flags are for staff only.
      await expect(reviewFlagsFor(ctx, learner, { type: "section", id: sec!.id })).rejects.toBeInstanceOf(AccessDeniedError);
      const flags = await reviewFlagsFor(ctx, assessor, { type: "section", id: sec!.id });
      expect(flags.length).toBeGreaterThan(0);
      // Ticked off before the text was approved (above): resolved, not deleted.
      const rows = await t.db.select().from(reviewFlags).where(and(eq(reviewFlags.targetId, sec!.id), eq(reviewFlags.status, "resolved")));
      expect(rows.length).toBe(flags.length);
    });
  });
});

// Package ids repeat between programmes (every QCTO programme has a KM-01-S01-Q01).
// 2026-12-12: importing a second programme matched the first one's questions and
// briefs by id, moved them and gave them the second programme's text.
describe("a second programme that reuses the same package ids", () => {
  const secondProgramme = () => {
    const f = syntheticPackage();
    f.set(
      "qualification.yaml",
      f.get("qualification.yaml")!.replace('"SP-000001"', '"SP-000002"').replace('"000000-000-00-00"', '"000000-000-00-01"').replace('"Fake Programme"', '"Second Fake Programme"'),
    );
    const other = (rows: Record<string, string>[]) => rows.map((r) => ({ ...r, stem: `Second programme: ${r.stem}` }));
    f.set("question-bank/section-checks.csv", questionCsv(other(checkRows())));
    f.set("question-bank/assessment-bank.csv", questionCsv(other(bankRows())));
    f.set("practical/briefs/pm-01-ps01.md", f.get("practical/briefs/pm-01-ps01.md")!.replace("Practical brief: Fake task", "Practical brief: Second fake task"));
    return f;
  };
  const snapshot = (qualificationId: string) => t.sql`
    SELECT q.id, q.external_ref, q.bank_id, q.section_id, q.current_version_id, q.status, q.qualification_id,
      (SELECT count(*)::int FROM question_versions v WHERE v.question_id = q.id) AS versions
    FROM questions q WHERE q.qualification_id = ${qualificationId} ORDER BY q.external_ref`;
  const briefSnapshot = (qualificationId: string) => t.sql`
    SELECT id, external_ref, module_id, title, status FROM practical_briefs WHERE qualification_id = ${qualificationId} ORDER BY external_ref`;

  it("imports as its own questions and briefs and leaves the first programme exactly as it was", async () => {
    const admin = await staff("sdp_admin");
    const [first] = await t.sql<{ id: string }[]>`SELECT id FROM qualifications WHERE external_ref = 'SP-000001'`;
    const before = await snapshot(first!.id);
    const briefsBefore = await briefSnapshot(first!.id);
    const flagsBefore = await t.sql`SELECT id, target_id FROM review_flags ORDER BY id`;
    expect(before.length).toBe(8);
    // The first programme has approved questions (from the tests above): the old bug gave them new versions.
    expect(before.some((q) => q.status === "active")).toBe(true);

    const r = await runImport(secondProgramme(), admin);
    expect(r.counts.qualification.created).toBe(1);
    expect(r.counts.questions).toMatchObject({ created: 8, updated: 0, unchanged: 0, newVersions: 0 });
    expect(r.counts.briefs).toMatchObject({ created: 1, updated: 0, unchanged: 0 });
    expect(r.counts.flagsCreated).toBe(3);
    expect(r.counts.flagsExisting).toBe(0);

    expect(await snapshot(first!.id)).toEqual(before);
    expect(await briefSnapshot(first!.id)).toEqual(briefsBefore);
    // The first programme's review flags are untouched; the new ones point at the second programme.
    const flagsAfter = await t.sql<{ id: string; target_id: string }[]>`SELECT id, target_id FROM review_flags ORDER BY id`;
    expect(flagsAfter.filter((f) => flagsBefore.some((b) => b.id === f.id))).toEqual(flagsBefore);

    const second = r.qualificationId;
    const mine = await snapshot(second);
    expect(mine.map((q) => q.external_ref)).toEqual(before.map((q) => q.external_ref));
    expect(mine.every((q) => q.versions === 1 && q.status === "draft" && !before.some((b) => b.id === q.id))).toBe(true);
    const stems = await t.sql<{ stem: string }[]>`
      SELECT v.stem FROM questions q JOIN question_versions v ON v.id = q.current_version_id WHERE q.qualification_id = ${second}`;
    expect(stems.every((s) => s.stem.startsWith("Second programme: "))).toBe(true);
    const [brief] = await briefSnapshot(second);
    expect(brief).toMatchObject({ external_ref: "PM-01-PS01-BRIEF", title: "Second fake task" });
    // Every question and brief sits in its own programme's modules.
    const [stray] = await t.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM questions q JOIN question_banks b ON b.id = q.bank_id JOIN modules m ON m.id = b.module_id
      WHERE m.qualification_id <> q.qualification_id`;
    expect(stray!.n).toBe(0);
  });

  it("re-importing either programme changes and duplicates nothing", async () => {
    const admin = await staff("sdp_admin");
    const again = await runImport(secondProgramme(), admin);
    expect(again.counts.questions).toMatchObject({ created: 0, updated: 0, newVersions: 0 });
    expect(again.counts.briefs).toMatchObject({ created: 0, updated: 0 });
    expect(again.counts.flagsCreated).toBe(0);
  });

  it("the database refuses an imported question or brief without a course", async () => {
    const [q] = await t.sql<{ id: string }[]>`SELECT id FROM questions WHERE external_ref IS NOT NULL LIMIT 1`;
    await expect(t.sql`UPDATE questions SET qualification_id = NULL WHERE id = ${q!.id}`).rejects.toThrow(/questions_external_ref_has_qualification/);
    const [b] = await t.sql<{ id: string }[]>`SELECT id FROM practical_briefs WHERE external_ref IS NOT NULL LIMIT 1`;
    await expect(t.sql`UPDATE practical_briefs SET qualification_id = NULL WHERE id = ${b!.id}`).rejects.toThrow(/practical_briefs_external_ref_has_qualification/);
  });
});
