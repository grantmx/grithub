import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as s from "../src/schema";
import { SuperAdminError, parseArgs, runSuperAdmin } from "../src/superAdmin";
import { createTestDb, expectPgError, makeFixture, PG, type TestDb } from "./helpers";

/**
 * Super admin (design.md §14, 2026-12-05; migration 0029): granted only by the
 * database owner, global, and may give both content approval stages.
 */

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t?.teardown();
});

async function activeUser(label: string) {
  const [u] = await t.db
    .insert(s.users)
    .values({ displayName: `Fixture ${label} (fake)`, email: `${label}-${randomBytes(4).toString("hex")}@example.invalid`, status: "active" })
    .returning();
  return u!;
}

describe("db:super-admin", () => {
  it("parses its arguments", () => {
    expect(parseArgs(["grant", "a@example.invalid"])).toEqual({ action: "grant", email: "a@example.invalid" });
    expect(parseArgs(["list"])).toEqual({ action: "list" });
    expect(() => parseArgs(["grant"])).toThrow(SuperAdminError);
    expect(() => parseArgs(["promote", "a@example.invalid"])).toThrow(SuperAdminError);
  });

  it("grants once, lists, revokes, and audits ids only", async () => {
    const u = await activeUser("owner");
    const g1 = await runSuperAdmin(t.sql, { action: "grant", email: u.email.toUpperCase() });
    expect(g1).toEqual({ action: "grant", userId: u.id, changed: true });
    expect(await runSuperAdmin(t.sql, { action: "grant", email: u.email })).toMatchObject({ changed: false });
    const list = await runSuperAdmin(t.sql, { action: "list" });
    expect(list.action === "list" && list.userIds).toContain(u.id);
    expect(await runSuperAdmin(t.sql, { action: "revoke", email: u.email })).toMatchObject({ changed: true });
    const audit = await t.db.select().from(s.auditLog).where(eq(s.auditLog.entityId, u.id));
    expect(audit.map((a) => a.action)).toEqual(["owner.super_admin.granted", "owner.super_admin.revoked"]);
    expect(JSON.stringify(audit)).not.toContain(u.email);
  });

  it("refuses unknown or inactive accounts", async () => {
    await expect(runSuperAdmin(t.sql, { action: "grant", email: "nobody@example.invalid" })).rejects.toThrow(SuperAdminError);
    const [invited] = await t.db
      .insert(s.users)
      .values({ displayName: "Fixture Invited (fake)", email: `invited-${randomBytes(4).toString("hex")}@example.invalid` })
      .returning();
    await expect(runSuperAdmin(t.sql, { action: "grant", email: invited!.email })).rejects.toThrow(/isn't active/);
  });

  it("is a global role (no cohort)", async () => {
    const u = await activeUser("scoped");
    const f = await makeFixture(t.db);
    const [c] = await t.db
      .insert(s.cohorts)
      .values({ qualificationId: f.qualification.id, name: "Fixture cohort", startsOn: "2030-01-01", endsOn: "2030-12-31" })
      .returning();
    await expectPgError(
      t.db.insert(s.roleGrants).values({ userId: u.id, role: "super_admin", cohortId: c!.id }),
      PG.checkViolation,
    );
  });
});

describe("content approval by a super admin", () => {
  it("may approve both stages of the same version alone", async () => {
    const f = await makeFixture(t.db);
    const u = await activeUser("both-stages");
    await t.db.insert(s.roleGrants).values({ userId: u.id, role: "super_admin" });
    const base = { targetType: "question_version" as const, targetId: f.version.id, targetVersion: 1, outcome: "approved" as const, reviewerId: u.id };
    await t.db.insert(s.contentApprovals).values({ ...base, stage: "assessor" });
    await t.db.insert(s.contentApprovals).values({ ...base, stage: "moderator" });
    await t.db.update(s.questions).set({ status: "active", currentVersionId: f.version.id }).where(eq(s.questions.id, f.question.id));
  });

  it("still needs the assessor stage first", async () => {
    const f = await makeFixture(t.db);
    const u = await activeUser("order");
    await t.db.insert(s.roleGrants).values({ userId: u.id, role: "super_admin" });
    await expectPgError(
      t.db.insert(s.contentApprovals).values({
        targetType: "question_version", targetId: f.version.id, targetVersion: 1, outcome: "approved", reviewerId: u.id, stage: "moderator",
      }),
      PG.checkViolation,
      /assessor must approve/,
    );
  });

  it("an assessor-and-moderator who isn't super admin still can't approve twice", async () => {
    const f = await makeFixture(t.db);
    const u = await activeUser("dual");
    const [c] = await t.db
      .insert(s.cohorts)
      .values({ qualificationId: f.qualification.id, name: "Dual cohort", startsOn: "2030-01-01", endsOn: "2030-12-31" })
      .returning();
    await t.db.insert(s.roleGrants).values([
      { userId: u.id, role: "assessor", cohortId: c!.id },
      { userId: u.id, role: "moderator", cohortId: c!.id },
    ]);
    const base = { targetType: "question_version" as const, targetId: f.version.id, targetVersion: 1, outcome: "approved" as const, reviewerId: u.id };
    await t.db.insert(s.contentApprovals).values({ ...base, stage: "assessor" });
    await expectPgError(t.db.insert(s.contentApprovals).values({ ...base, stage: "moderator" }), PG.checkViolation, /different person/);
  });
});
