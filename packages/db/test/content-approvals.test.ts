import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as s from "../src/schema";
import { approveForTest, testReviewers } from "../src/testing";
import { createTestDb, expectPgError, makeFixture, PG, type TestDb } from "./helpers";

/**
 * Content approval workflow (ADR-019, migration 0026): assessor approval, then
 * approval by a different moderator, before anything reaches learners; approved
 * versions are frozen; approvals are append-only.
 */

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t?.teardown();
});

const approval = (
  type: "question_version" | "content_item" | "practical_brief",
  id: string,
  version: number,
  stage: "assessor" | "moderator",
  reviewerId: string,
  outcome: "approved" | "changes_requested" = "approved",
) =>
  t.db.insert(s.contentApprovals).values({
    targetType: type,
    targetId: id,
    targetVersion: version,
    stage,
    outcome,
    reviewerId,
  });

const activate = (questionId: string, versionId: string) =>
  t.db
    .update(s.questions)
    .set({ status: "active", currentVersionId: versionId })
    .where(eq(s.questions.id, questionId));

describe("question versions", () => {
  it("can't go live without approval, or with assessor approval only", async () => {
    const f = await makeFixture(t.db);
    const r = await testReviewers(t.db);
    await expectPgError(activate(f.question.id, f.version.id), PG.checkViolation, /not approved/);
    await approval("question_version", f.version.id, 1, "assessor", r.assessorId);
    await expectPgError(activate(f.question.id, f.version.id), PG.checkViolation, /not approved/);
    await approval("question_version", f.version.id, 1, "moderator", r.moderatorId);
    await activate(f.question.id, f.version.id);
  });

  it("can't be inserted as active with an unapproved version", async () => {
    const f = await makeFixture(t.db);
    await expectPgError(
      t.db.insert(s.questions).values({ bankId: f.bank.id, status: "active", currentVersionId: f.version.id }),
      PG.checkViolation,
    );
  });

  it("need the assessor first and a different moderator", async () => {
    const f = await makeFixture(t.db);
    const r = await testReviewers(t.db);
    await expectPgError(
      approval("question_version", f.version.id, 1, "moderator", r.moderatorId),
      PG.checkViolation,
      /assessor must approve/,
    );
    // A person holding both roles can't approve at both stages.
    await t.db.update(s.users).set({ status: "active" }).where(eq(s.users.id, f.assessor.id));
    await t.db.insert(s.roleGrants).values([
      { userId: f.assessor.id, role: "assessor", cohortId: f.cohort.id },
      { userId: f.assessor.id, role: "moderator", cohortId: f.cohort.id },
    ]);
    await approval("question_version", f.version.id, 1, "assessor", f.assessor.id);
    await expectPgError(
      approval("question_version", f.version.id, 1, "moderator", f.assessor.id),
      PG.checkViolation,
      /different person/,
    );
    await approval("question_version", f.version.id, 1, "moderator", r.moderatorId);
  });

  it("need reviewers who are active and hold the stage's role", async () => {
    const f = await makeFixture(t.db);
    // f.assessor has no role grant and is only invited.
    await expectPgError(
      approval("question_version", f.version.id, 1, "assessor", f.assessor.id),
      PG.checkViolation,
      /active assessor/,
    );
  });

  it("must name an existing version", async () => {
    const f = await makeFixture(t.db);
    const r = await testReviewers(t.db);
    await expectPgError(
      approval("question_version", f.version.id, 2, "assessor", r.assessorId),
      PG.checkViolation,
      /does not exist/,
    );
  });

  it("are frozen once approved, with their answers", async () => {
    const f = await makeFixture(t.db);
    const r = await testReviewers(t.db);
    await approval("question_version", f.version.id, 1, "assessor", r.assessorId);
    await expectPgError(
      t.db.update(s.questionVersions).set({ stem: "Changed?" }).where(eq(s.questionVersions.id, f.version.id)),
      PG.restrictViolation,
      /approved/,
    );
    await expectPgError(
      t.db.update(s.answerOptions).set({ isCorrect: true }).where(eq(s.answerOptions.id, f.options[1]!.id)),
      PG.restrictViolation,
    );
    await expectPgError(
      t.db.insert(s.answerOptions).values({ questionVersionId: f.version.id, label: "New", authorOrder: 3 }),
      PG.restrictViolation,
    );
    // A new version is the way to change it.
    await t.db.insert(s.questionVersions).values({ questionId: f.question.id, versionNo: 2, stem: "Changed?" });
  });

  it("keep serving the approved version until the new one is approved", async () => {
    const f = await makeFixture(t.db);
    await approveForTest(t.db, { type: "question_version", id: f.version.id, version: 1 });
    await activate(f.question.id, f.version.id);
    const [v2] = await t.db
      .insert(s.questionVersions)
      .values({ questionId: f.question.id, versionNo: 2, stem: "Fixed typo?" })
      .returning();
    await expectPgError(
      t.db.update(s.questions).set({ currentVersionId: v2!.id }).where(eq(s.questions.id, f.question.id)),
      PG.checkViolation,
    );
    await approveForTest(t.db, { type: "question_version", id: v2!.id, version: 2 });
    await t.db.update(s.questions).set({ currentVersionId: v2!.id }).where(eq(s.questions.id, f.question.id));
  });
});

describe("approval records", () => {
  it("are append-only", async () => {
    const f = await makeFixture(t.db);
    const r = await testReviewers(t.db);
    await approval("question_version", f.version.id, 1, "assessor", r.assessorId);
    await expectPgError(t.sql`UPDATE content_approvals SET note = 'x'`, PG.restrictViolation);
    await expectPgError(t.sql`DELETE FROM content_approvals`, PG.restrictViolation);
    await expectPgError(t.sql`TRUNCATE content_approvals`, PG.restrictViolation);
  });

  it("can't be inserted as legacy after the migration", async () => {
    const f = await makeFixture(t.db);
    await expectPgError(
      t.db.insert(s.contentApprovals).values({
        targetType: "question_version",
        targetId: f.version.id,
        targetVersion: 1,
        stage: "assessor",
        outcome: "approved",
        legacy: true,
      }),
      PG.checkViolation,
      /legacy/,
    );
  });

  it("allow a moderator to request changes without approving", async () => {
    const f = await makeFixture(t.db);
    const r = await testReviewers(t.db);
    await approval("question_version", f.version.id, 1, "assessor", r.assessorId);
    await approval("question_version", f.version.id, 1, "moderator", r.moderatorId, "changes_requested");
    await expectPgError(activate(f.question.id, f.version.id), PG.checkViolation);
  });
});

describe("section content", () => {
  it("can't be published without both approvals", async () => {
    const f = await makeFixture(t.db);
    await expectPgError(
      t.db.insert(s.contentItems).values({ sectionId: f.section.id, kind: "text", title: "T", body: "B", status: "published" }),
      PG.checkViolation,
      /not approved/,
    );
    const [item] = await t.db
      .insert(s.contentItems)
      .values({ sectionId: f.section.id, kind: "text", title: "T", body: "B" })
      .returning();
    await approveForTest(t.db, { type: "content_item", id: item!.id, version: 1 });
    await t.db.update(s.contentItems).set({ status: "published" }).where(eq(s.contentItems.id, item!.id));
  });

  it("is frozen once approved: changing it means a new version", async () => {
    const f = await makeFixture(t.db);
    const [item] = await t.db
      .insert(s.contentItems)
      .values({ sectionId: f.section.id, kind: "text", title: "T", body: "B" })
      .returning();
    await approveForTest(t.db, { type: "content_item", id: item!.id, version: 1 });
    await t.db.update(s.contentItems).set({ status: "published" }).where(eq(s.contentItems.id, item!.id));
    await expectPgError(
      t.db.update(s.contentItems).set({ body: "Changed" }).where(eq(s.contentItems.id, item!.id)),
      PG.restrictViolation,
    );
    // Bumping the version while staying published still needs approval of the new version.
    await expectPgError(
      t.db.update(s.contentItems).set({ body: "Changed", version: 2 }).where(eq(s.contentItems.id, item!.id)),
      PG.checkViolation,
    );
    await expectPgError(t.db.delete(s.contentItems).where(eq(s.contentItems.id, item!.id)), PG.restrictViolation);
  });
});

describe("practical briefs", () => {
  it("can't be published without approval; approved briefs and rubrics are frozen", async () => {
    const f = await makeFixture(t.db);
    const [pm] = await t.db
      .insert(s.modules)
      .values({ qualificationId: f.qualification.id, code: "TEST-PM", type: "practical", title: "PM", credits: 1 })
      .returning();
    const [brief] = await t.db
      .insert(s.practicalBriefs)
      .values({ moduleId: pm!.id, curriculumComponentRef: "PM-PS01", title: "B", instructions: "I", assessmentCriteria: "C" })
      .returning();
    await t.db.insert(s.briefCriteria).values({ briefId: brief!.id, code: "1", label: "L", sortOrder: 1 });
    await expectPgError(
      t.db.update(s.practicalBriefs).set({ status: "published", publishedAt: new Date() }).where(eq(s.practicalBriefs.id, brief!.id)),
      PG.checkViolation,
    );
    await approveForTest(t.db, { type: "practical_brief", id: brief!.id, version: 1 });
    await expectPgError(
      t.db.update(s.practicalBriefs).set({ instructions: "Changed" }).where(eq(s.practicalBriefs.id, brief!.id)),
      PG.restrictViolation,
    );
    await expectPgError(
      t.db.insert(s.briefCriteria).values({ briefId: brief!.id, code: "2", label: "L2", sortOrder: 2 }),
      PG.restrictViolation,
    );
    await t.db.update(s.practicalBriefs).set({ status: "published", publishedAt: new Date() }).where(eq(s.practicalBriefs.id, brief!.id));
    expect((await t.db.select().from(s.practicalBriefs).where(eq(s.practicalBriefs.id, brief!.id)))[0]!.status).toBe("published");
  });
});

describe("tenancy readiness", () => {
  it("every content table added for imports has a tenant_id", async () => {
    const rows = await t.sql<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name = 'tenant_id'`;
    const withTenant = new Set(rows.map((r) => r.table_name));
    for (const table of [
      "qualifications",
      "modules",
      "sections",
      "question_banks",
      "questions",
      "practical_briefs",
      "curriculum_components",
      "section_components",
      "glossary_terms",
      "section_glossary_terms",
      "section_media_scripts",
      "section_audio",
      "review_flags",
      "content_approvals",
    ]) {
      expect(withTenant.has(table), table).toBe(true);
    }
  });
});
