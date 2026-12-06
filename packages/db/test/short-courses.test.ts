import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as s from "../src/schema";
import { testReviewers } from "../src/testing";
import { createTestDb, expectPgError, makeFixture, PG, type TestDb } from "./helpers";

/**
 * Non-accredited short courses and GRIT Hub certificates (ADR-022, migration
 * 0030): course kind, open cohorts, final-exam blueprints, single sign-off
 * approval and certificate rules. All data is made up.
 */

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t?.teardown();
});

let n = 0;
const tag = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

function one<T>(rows: T[]): T {
  const r = rows[0];
  if (!r) throw new Error("no row");
  return r;
}

async function activeUser(label: string) {
  return one(
    await t.db
      .insert(s.users)
      .values({ displayName: `Fake ${label}`, email: `${label}.${tag()}@example.invalid`, status: "active" })
      .returning(),
  );
}

async function sdpAdmin() {
  const u = await activeUser("sdp-admin");
  await t.db.insert(s.roleGrants).values({ userId: u.id, role: "sdp_admin" });
  return u;
}

/** A short course with one module, one section, a check question, an open cohort and an enrolment. */
async function shortCourse() {
  const qualification = one(
    await t.db
      .insert(s.qualifications)
      .values({ kind: "short_course", title: "Fake short course", externalRef: `SC-${tag()}` })
      .returning(),
  );
  const mod = one(
    await t.db
      .insert(s.modules)
      .values({ qualificationId: qualification.id, code: "M01", type: "knowledge", title: "Fake module" })
      .returning(),
  );
  const section = one(
    await t.db
      .insert(s.sections)
      .values({ moduleId: mod.id, title: "Fake lesson", curriculumComponentRef: "M01" })
      .returning(),
  );
  const bank = one(
    await t.db
      .insert(s.questionBanks)
      .values({ moduleId: mod.id, curriculumComponentRef: "M01", title: "Fake bank" })
      .returning(),
  );
  const question = one(await t.db.insert(s.questions).values({ bankId: bank.id }).returning());
  const version = one(
    await t.db
      .insert(s.questionVersions)
      .values({ questionId: question.id, versionNo: 1, stem: "Fake stem?" })
      .returning(),
  );
  const cohort = one(
    await t.db
      .insert(s.cohorts)
      .values({ qualificationId: qualification.id, name: "Open", startsOn: "2030-01-01", openEnrolment: true })
      .returning(),
  );
  const learner = await activeUser("learner");
  const enrolment = one(
    await t.db.insert(s.enrolments).values({ userId: learner.id, cohortId: cohort.id }).returning(),
  );
  return { qualification, module: mod, section, bank, question, version, cohort, learner, enrolment };
}

const finalBlueprint = (moduleId: string, extra: Partial<typeof s.assessmentBlueprints.$inferInsert> = {}) =>
  t.db
    .insert(s.assessmentBlueprints)
    .values({ moduleId, title: "Final exam", kind: "final", passMarkPercent: 70, maxAttempts: 3, ...extra })
    .returning();

describe("course kind", () => {
  it("accredited courses still need a curriculum code and NQF level", async () => {
    await expectPgError(
      t.db.insert(s.qualifications).values({ title: "No codes" }),
      PG.checkViolation,
      /qualifications_accredited_codes/,
    );
    await expectPgError(
      t.db.insert(s.qualifications).values({ title: "No NQF", curriculumCode: `C-${tag()}` }),
      PG.checkViolation,
    );
  });

  it("short courses need neither, and their modules need no credits", async () => {
    const c = await shortCourse();
    expect(c.qualification.curriculumCode).toBeNull();
    expect(c.module.credits).toBeNull();
  });

  it("keeps NQF levels in range when set", async () => {
    await expectPgError(
      t.db.insert(s.qualifications).values({ kind: "short_course", title: "Bad NQF", nqfLevel: 11 }),
      PG.checkViolation,
      /nqf_level_range/,
    );
  });
});

describe("cohorts", () => {
  it("need an end date unless they are open", async () => {
    const f = await makeFixture(t.db);
    await expectPgError(
      t.db.insert(s.cohorts).values({ qualificationId: f.qualification.id, name: `No end ${tag()}`, startsOn: "2030-01-01" }),
      PG.checkViolation,
      /cohorts_ends_on_unless_open/,
    );
  });

  it("allow one open cohort per course", async () => {
    const c = await shortCourse();
    await expectPgError(
      t.db
        .insert(s.cohorts)
        .values({ qualificationId: c.qualification.id, name: "Open 2", startsOn: "2030-01-01", openEnrolment: true }),
      PG.uniqueViolation,
    );
  });
});

describe("final exam blueprints", () => {
  it("belong only to short courses", async () => {
    const f = await makeFixture(t.db);
    await expectPgError(finalBlueprint(f.module.id), PG.checkViolation, /only to a short course/);
    const c = await shortCourse();
    await finalBlueprint(c.module.id);
  });

  it("are never in person", async () => {
    const c = await shortCourse();
    await expectPgError(finalBlueprint(c.module.id, { inPersonOnly: true }), PG.checkViolation, /final_online/);
  });

  it("short courses have no summative papers", async () => {
    const c = await shortCourse();
    await expectPgError(
      t.db
        .insert(s.assessmentBlueprints)
        .values({ moduleId: c.module.id, title: "Summative", kind: "summative", passMarkPercent: 50, inPersonOnly: true }),
      PG.checkViolation,
      /no summative/,
    );
  });

  it("fix the course kind once it has a final exam", async () => {
    const c = await shortCourse();
    await finalBlueprint(c.module.id);
    await expectPgError(
      t.db
        .update(s.qualifications)
        .set({ kind: "accredited", curriculumCode: `C-${tag()}`, nqfLevel: 4 })
        .where(eq(s.qualifications.id, c.qualification.id)),
      PG.checkViolation,
      /kind cannot change/,
    );
  });
});

describe("single sign-off for short-course content", () => {
  const approve = (versionId: string, stage: "assessor" | "moderator", reviewerId: string) =>
    t.db.insert(s.contentApprovals).values({
      targetType: "question_version",
      targetId: versionId,
      targetVersion: 1,
      stage,
      outcome: "approved",
      reviewerId,
    });

  it("one SDP admin records both stages, and the question can go live", async () => {
    const c = await shortCourse();
    const admin = await sdpAdmin();
    await expectPgError(approve(c.version.id, "moderator", admin.id), PG.checkViolation, /assessor must approve/);
    await approve(c.version.id, "assessor", admin.id);
    await approve(c.version.id, "moderator", admin.id);
    await t.db
      .update(s.questions)
      .set({ status: "active", currentVersionId: c.version.id })
      .where(eq(s.questions.id, c.question.id));
  });

  it("assessors and moderators don't approve short courses", async () => {
    const c = await shortCourse();
    const r = await testReviewers(t.db);
    await expectPgError(approve(c.version.id, "assessor", r.assessorId), PG.checkViolation, /SDP admin or a super admin/);
  });

  it("accredited content still needs a different moderator, even from an SDP admin", async () => {
    const f = await makeFixture(t.db);
    const admin = await sdpAdmin();
    await expectPgError(approve(f.version.id, "assessor", admin.id), PG.checkViolation, /reviewer must be an active assessor/);
  });
});

describe("certificates", () => {
  async function passed() {
    const c = await shortCourse();
    const bp = one(await finalBlueprint(c.module.id));
    const attempt = one(
      await t.db
        .insert(s.assessmentAttempts)
        .values({ enrolmentId: c.enrolment.id, blueprintId: bp.id, attemptNo: 1, status: "graded", scoreRaw: 8, scoreMax: 10, submittedAt: new Date() })
        .returning(),
    );
    return { ...c, blueprint: bp, attempt };
  }

  const issue = (c: Awaited<ReturnType<typeof passed>>, number = `GH-2030-${tag()}`) =>
    t.db
      .insert(s.certificates)
      .values({
        number,
        userId: c.learner.id,
        qualificationId: c.qualification.id,
        enrolmentId: c.enrolment.id,
        attemptId: c.attempt.id,
        nameOnCertificate: "Fake Learner",
      })
      .returning();

  it("need a graded final attempt on a short-course enrolment", async () => {
    const c = await passed();
    await t.db.update(s.assessmentAttempts).set({ status: "in_progress" }).where(eq(s.assessmentAttempts.id, c.attempt.id));
    await expectPgError(issue(c), PG.checkViolation, /graded final exam attempt/);
  });

  it("are one per enrolment", async () => {
    const c = await passed();
    await issue(c);
    await expectPgError(issue(c), PG.uniqueViolation);
  });

  it("change only by reissue, and are never deleted", async () => {
    const c = await passed();
    const cert = one(await issue(c));
    const where = eq(s.certificates.id, cert.id);
    await expectPgError(
      t.db.update(s.certificates).set({ nameOnCertificate: "Other Name" }).where(where),
      PG.checkViolation,
      /reissue/,
    );
    await expectPgError(
      t.db.update(s.certificates).set({ number: "GH-0000-000000", version: 2, reissuedAt: new Date() }).where(where),
      PG.restrictViolation,
    );
    await t.db
      .update(s.certificates)
      .set({ nameOnCertificate: "Corrected Name", version: 2, reissuedAt: new Date() })
      .where(where);
    await expectPgError(t.db.delete(s.certificates).where(where), PG.restrictViolation, /cannot be deleted/);
  });
});

describe("enrolments and identities", () => {
  it("completed_at only on completed enrolments", async () => {
    const c = await shortCourse();
    const where = eq(s.enrolments.id, c.enrolment.id);
    await expectPgError(
      t.db.update(s.enrolments).set({ completedAt: new Date() }).where(where),
      PG.checkViolation,
      /completed_at_status/,
    );
    await t.db.update(s.enrolments).set({ status: "completed", completedAt: new Date() }).where(where);
  });

  it("a passport needs its issuing country", async () => {
    const u = await activeUser("identity");
    const row = { userId: u.id, fullName: "Fake Person", idEnc: new Uint8Array([1]), idHash: "h" };
    await expectPgError(
      t.db.insert(s.learnerIdentities).values({ ...row, idType: "passport" }),
      PG.checkViolation,
      /passport_country/,
    );
    await expectPgError(
      t.db.insert(s.learnerIdentities).values({ ...row, idType: "sa_id", passportCountry: "NA" }),
      PG.checkViolation,
    );
    await t.db.insert(s.learnerIdentities).values({ ...row, idType: "passport", passportCountry: "NA" });
  });
});
