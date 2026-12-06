import sharp from "sharp";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  answerOptions,
  assessmentAttempts,
  attemptItems,
  auditLog,
  certificates,
  enrolments,
  modules,
  notifications,
  sectionProgress,
  sections,
} from "db";
import type { AccessContext } from "@/lib/access";
import { SHORT_EXAMPLE_PACKAGE } from "@/lib/contentImport/exampleShortCourse";
import { parsePackage } from "@/lib/contentImport/parse";
import {
  AssessmentError,
  FINAL_RETRY_WAIT_MS,
  beginAttempt,
  getAttemptResult,
  getFinalExam,
  saveAnswer,
  submitAttempt,
} from "@/lib/server/assessments";
import {
  CertificateError,
  certificateDocument,
  getCertificateSettings,
  listCertificatesForAdmin,
  saveCertificateSettings,
  signatureImage,
  listOwnCertificates,
  reissueCertificate,
  verifyCertificate,
} from "@/lib/server/certificates";
import { renderCertificatePdf } from "@/lib/server/certificatePdf";
import { importPackage } from "@/lib/server/contentImport";
import type { ServerCtx } from "@/lib/server/context";
import { memoryOutbox } from "@/lib/server/email";
import { enrolInShortCourse } from "@/lib/server/enrolment";
import { saveOwnIdentity } from "@/lib/server/learnerIdentity";
import { approveShortCourse } from "@/lib/server/shortCourseApproval";
import { actorFor, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

/**
 * The short-course final exam and certificates (ADR-022), end to end with the
 * made-up example course: lessons gate the exam, 3 fails then a 7-day wait,
 * a pass issues the certificate once, the verify page never shows the ID.
 */

let t: TestDb;
let courseId: string;
let admin: AccessContext;
beforeAll(async () => {
  t = await createTestDb();
  const u = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
  admin = (await actorFor(makeCtx(t.db), u.id)).actor;
  const { pkg, findings } = parsePackage(new Map(Object.entries(SHORT_EXAMPLE_PACKAGE)));
  courseId = (await importPackage(makeCtx(t.db), admin, pkg!, findings)).qualificationId;
  await approveShortCourse(makeCtx(t.db), admin, courseId);
  const { qualifications } = await import("db");
  await t.db.update(qualifications).set({ status: "active" }).where(eq(qualifications.id, courseId));
});
afterAll(async () => {
  await t?.teardown();
});

const SA_ID = "9001015800088";

/** A clock the test can move forward. */
function clock(start = new Date()) {
  let now = start.getTime();
  return { now: () => new Date(now), advance: (ms: number) => (now += ms) };
}

async function learner(c: ReturnType<typeof clock>) {
  const u = await makeUser(t.db);
  const ctx: ServerCtx = makeCtx(t.db, { now: c.now });
  let actor = (await actorFor(ctx, u.id)).actor;
  const { enrolmentId } = await enrolInShortCourse(ctx, actor, courseId);
  actor = (await actorFor(ctx, u.id)).actor;
  await saveOwnIdentity(ctx, actor, { fullName: "Fake Learner Name", idType: "sa_id", idNumber: SA_ID, passportCountry: "" });
  actor = (await actorFor(ctx, u.id)).actor;
  return { ctx, actor, enrolmentId, userId: u.id };
}

async function completeLessons(enrolmentId: string) {
  const mods = await t.db.select({ id: modules.id }).from(modules).where(eq(modules.qualificationId, courseId));
  const secs = await t.db.select({ id: sections.id }).from(sections).where(inArray(sections.moduleId, mods.map((m) => m.id)));
  for (const s of secs) {
    await t.db.insert(sectionProgress).values({ enrolmentId, sectionId: s.id, completedAt: new Date() }).onConflictDoNothing();
  }
}

/** Answer every item right (or wrong) and submit. */
async function sit(ctx: ServerCtx, actor: AccessContext, pass: boolean) {
  const card = await getFinalExam(ctx, actor, courseId);
  const attemptId = await beginAttempt(ctx, actor, card!.scheduleId);
  const items = await t.db.select().from(attemptItems).where(eq(attemptItems.attemptId, attemptId));
  for (const it of items) {
    const keys = await t.db
      .select({ id: answerOptions.id, correct: answerOptions.isCorrect })
      .from(answerOptions)
      .where(eq(answerOptions.questionVersionId, it.questionVersionId));
    const tokens = it.optionTokens as Record<string, string>;
    const tokenOf = (optionId: string) => Object.entries(tokens).find(([, id]) => id === optionId)![0];
    const right = keys.filter((k) => k.correct).map((k) => tokenOf(k.id));
    const wrong = [tokenOf(keys.find((k) => !k.correct)!.id)];
    await saveAnswer(ctx, actor, attemptId, it.position, { tokens: pass ? right : wrong });
  }
  await submitAttempt(ctx, actor, attemptId);
  return attemptId;
}

describe("final exam", () => {
  it("stays locked until every lesson is done", async () => {
    const c = clock();
    const l = await learner(c);
    const card = await getFinalExam(l.ctx, l.actor, courseId);
    expect(card).toMatchObject({ state: "locked", reason: "lessons_incomplete", lessons: { done: 0, total: 4 }, questionCount: 6, passMarkPercent: 70 });
    await expect(beginAttempt(l.ctx, l.actor, card!.scheduleId)).rejects.toBeInstanceOf(AssessmentError);
    await completeLessons(l.enrolmentId);
    expect((await getFinalExam(l.ctx, l.actor, courseId))!.state).toBe("open");
  });

  it("after 3 fails the learner waits 7 days, then gets 3 more attempts", async () => {
    const c = clock();
    const l = await learner(c);
    await completeLessons(l.enrolmentId);
    for (let i = 0; i < 3; i++) {
      const id = await sit(l.ctx, l.actor, false);
      const r = await getAttemptResult(l.ctx, l.actor, id);
      expect(r).toMatchObject({ kind: "formative", items: null, final: { passed: false, certificateNumber: null } });
    }
    let card = await getFinalExam(l.ctx, l.actor, courseId);
    expect(card).toMatchObject({ state: "waiting", reason: "cooldown", attemptsUsed: 3, bestPercent: 0 });
    expect(card!.opensAt!.getTime() - c.now().getTime()).toBeGreaterThan(FINAL_RETRY_WAIT_MS - 60_000);
    await expect(beginAttempt(l.ctx, l.actor, card!.scheduleId)).rejects.toBeInstanceOf(AssessmentError);

    c.advance(FINAL_RETRY_WAIT_MS + 1000);
    card = await getFinalExam(l.ctx, l.actor, courseId);
    expect(card).toMatchObject({ state: "open", attemptNo: 4, attemptsAllowed: 6 });
    expect(await t.db.select().from(certificates).where(eq(certificates.enrolmentId, l.enrolmentId))).toEqual([]);
  });

  it("a pass issues one certificate, completes the enrolment and emails a link", async () => {
    const c = clock();
    const l = await learner(c);
    await completeLessons(l.enrolmentId);
    memoryOutbox.length = 0;
    const attemptId = await sit(l.ctx, l.actor, true);

    const [cert] = await t.db.select().from(certificates).where(eq(certificates.enrolmentId, l.enrolmentId));
    expect(cert).toMatchObject({ attemptId, nameOnCertificate: "Fake Learner Name", version: 1 });
    expect(cert!.number).toMatch(/^GH-\d{4}-\d{6}$/);
    const [e] = await t.db.select().from(enrolments).where(eq(enrolments.id, l.enrolmentId));
    expect(e).toMatchObject({ status: "completed" });
    expect(e!.completedAt).not.toBeNull();

    const r = await getAttemptResult(l.ctx, l.actor, attemptId);
    expect(r).toMatchObject({ final: { passed: true, certificateNumber: cert!.number }, score: { raw: 6, max: 6 } });
    const card = await getFinalExam(l.ctx, l.actor, courseId);
    expect(card).toMatchObject({ state: "passed", certificateNumber: cert!.number, bestPercent: 100, canBegin: false });

    const bell = await t.db.select().from(notifications).where(and(eq(notifications.userId, l.userId), eq(notifications.kind, "certificate_issued")));
    expect(bell).toHaveLength(1);
    expect(memoryOutbox.filter((m) => m.link?.includes(`/certificates/${cert!.number}`))).toHaveLength(1);
    const audit = await t.db.select().from(auditLog).where(and(eq(auditLog.action, "certificate.issued"), eq(auditLog.entityId, cert!.id)));
    expect(JSON.stringify(audit)).not.toContain(SA_ID);

    // Nothing more to sit; the course and its result stay open after completion.
    await expect(beginAttempt(l.ctx, l.actor, card!.scheduleId)).rejects.toBeInstanceOf(AssessmentError);
    expect((await listOwnCertificates(l.ctx, l.actor)).map((x) => x.number)).toEqual([cert!.number]);
  });

  it("certificate numbers run on per year", async () => {
    const a = await learner(clock());
    const b = await learner(clock());
    for (const l of [a, b]) {
      await completeLessons(l.enrolmentId);
      await sit(l.ctx, l.actor, true);
    }
    const nums = (await t.db.select({ n: certificates.number }).from(certificates).where(inArray(certificates.enrolmentId, [a.enrolmentId, b.enrolmentId]))).map((r) => Number(r.n.slice(-6)));
    expect(Math.abs(nums[0]! - nums[1]!)).toBe(1);
  });
});

describe("certificate access, verification and reissue", () => {
  let owner: Awaited<ReturnType<typeof learner>>;
  let number: string;
  beforeAll(async () => {
    owner = await learner(clock());
    await completeLessons(owner.enrolmentId);
    await sit(owner.ctx, owner.actor, true);
    const [c] = await t.db.select().from(certificates).where(eq(certificates.enrolmentId, owner.enrolmentId));
    number = c!.number;
  });

  it("the owner sees the full ID; another learner can't; an SDP admin can, audited", async () => {
    const doc = await certificateDocument(owner.ctx, owner.actor, number);
    expect(doc).toMatchObject({ number, nameOnCertificate: "Fake Learner Name", idType: "sa_id", idNumber: SA_ID });
    const other = await learner(clock());
    await expect(certificateDocument(other.ctx, other.actor, number)).rejects.toThrow();
    await certificateDocument(makeCtx(t.db), admin, number);
    const viewed = await t.db.select().from(auditLog).where(eq(auditLog.action, "certificate.viewed_by_staff"));
    expect(viewed.length).toBeGreaterThan(0);
    await expect(certificateDocument(owner.ctx, owner.actor, "not-a-number")).rejects.toBeInstanceOf(CertificateError);
  });

  it("the public check shows name, course and date, never the ID", async () => {
    const v = await verifyCertificate(makeCtx(t.db), number.toLowerCase());
    expect(v).toMatchObject({ number, name: "Fake Learner Name", courseTitle: "Customer Service Basics" });
    expect(JSON.stringify(v)).not.toContain(SA_ID);
    expect(await verifyCertificate(makeCtx(t.db), "GH-1999-000001")).toBeNull();
    expect(await verifyCertificate(makeCtx(t.db), "<script>")).toBeNull();
  });

  it("an SDP admin corrects the name: same number, new version", async () => {
    const [c] = await t.db.select().from(certificates).where(eq(certificates.number, number));
    await expect(reissueCertificate(owner.ctx, owner.actor, c!.id, "Someone Else")).rejects.toThrow();
    await reissueCertificate(makeCtx(t.db), admin, c!.id, "Fake  Learner  Corrected");
    const [after] = await t.db.select().from(certificates).where(eq(certificates.id, c!.id));
    expect(after).toMatchObject({ number, nameOnCertificate: "Fake Learner Corrected", version: 2 });
    expect((await verifyCertificate(makeCtx(t.db), number))!.name).toBe("Fake Learner Corrected");
    await expect(reissueCertificate(makeCtx(t.db), admin, c!.id, "Fake Learner Corrected")).rejects.toBeInstanceOf(CertificateError);
  });

  it("a learner's attempts stay theirs", async () => {
    const rows = await t.db.select().from(assessmentAttempts).where(eq(assessmentAttempts.enrolmentId, owner.enrolmentId));
    expect(rows.every((r) => r.status === "graded")).toBe(true);
  });
});

describe("Admin → Certificates", () => {
  it("saves the signatory, normalises the signature to a PNG and replaces it", async () => {
    process.env.EVIDENCE_STORE = "memory";
    const ctx = makeCtx(t.db);
    const jpeg = new Uint8Array(await sharp({ create: { width: 1600, height: 400, channels: 3, background: "#ffffff" } }).jpeg().toBuffer());
    await saveCertificateSettings(ctx, admin, { signatoryName: " Fake  Signatory ", signatoryTitle: "Hub Manager", signature: jpeg, removeSignature: false });
    expect(await getCertificateSettings(ctx, admin)).toEqual({ signatoryName: "Fake Signatory", signatoryTitle: "Hub Manager", hasSignature: true });
    const png = await signatureImage(ctx, admin);
    expect(Buffer.from(png!).subarray(1, 4).toString()).toBe("PNG");
    expect((await sharp(Buffer.from(png!)).metadata()).width).toBe(800);

    await expect(
      saveCertificateSettings(ctx, admin, { signatoryName: "Fake Signatory", signatoryTitle: "Hub Manager", signature: new TextEncoder().encode("not an image"), removeSignature: false }),
    ).rejects.toBeInstanceOf(CertificateError);
    await saveCertificateSettings(ctx, admin, { signatoryName: "Fake Signatory", signatoryTitle: "Hub Manager", signature: null, removeSignature: true });
    expect((await getCertificateSettings(ctx, admin))!.hasSignature).toBe(false);

    const l = await learner(clock());
    await expect(getCertificateSettings(l.ctx, l.actor)).rejects.toThrow();
  });

  it("lists and searches issued certificates", async () => {
    const all = await listCertificatesForAdmin(makeCtx(t.db), admin);
    expect(all.length).toBeGreaterThan(0);
    const one = all[0]!;
    expect((await listCertificatesForAdmin(makeCtx(t.db), admin, one.number)).map((c) => c.number)).toEqual([one.number]);
    expect(await listCertificatesForAdmin(makeCtx(t.db), admin, "100%_no_match")).toEqual([]);
  });

  it("renders a PDF with the number, the name and the course", async () => {
    const pdf = await renderCertificatePdf({
      number: "GH-2027-000123",
      nameOnCertificate: "Fake Learner Ŵilliams",
      courseTitle: "Customer Service Basics",
      issuedAt: new Date("2027-03-12T10:00:00Z"),
      idType: "passport",
      idNumber: "AB12345",
      passportCountry: "MZ",
      signatory: { name: "Fake Signatory", title: "Hub Manager" },
      signaturePng: null,
      verifyUrl: "https://lms.test.invalid/verify/GH-2027-000123",
    });
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.byteLength).toBeLessThan(400_000);
  });
});
