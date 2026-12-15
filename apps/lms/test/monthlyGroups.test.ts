import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assessmentSchedules, cohorts, qualifications, roleGrants } from "db";
import { ensureAllGroups, getMonthlyPanel, saveMonthlySettings } from "@/lib/server/monthlyGroups";
import { makeAssessmentWorld } from "./assessmentWorld";
import { actorFor, auditActions, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

/** Monthly groups, phase 1 (ADR-025, design.md §14 2026-12-15). All data is fake. */

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t?.teardown();
});

const at = (iso: string) => makeCtx(t.db, { now: () => new Date(iso) });

async function setup(now = "2027-01-14T08:00:00Z") {
  const world = await makeAssessmentWorld(t.db, { kind: "formative" });
  const qualificationId = world.qualificationId;
  await t.db.update(qualifications).set({ priceCents: 150000 }).where(eq(qualifications.id, qualificationId));
  const admin = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
  const ctx = at(now);
  const { actor } = await actorFor(ctx, admin.id);
  const [f1, f2, assessor, moderator] = await Promise.all([1, 2, 3, 4].map(() => makeUser(t.db, { passkeys: 1 })));
  const base = {
    qualificationId,
    monthly: true,
    durationDays: 45,
    facilitatorIds: [f1!.id],
    assessorId: assessor!.id,
    moderatorIds: [moderator!.id],
  };
  return { world, qualificationId, admin, ctx, actor, f1: f1!, f2: f2!, assessor: assessor!, moderator: moderator!, base };
}

const groupsOf = (qualificationId: string) =>
  t.db
    .select()
    .from(cohorts)
    .where(and(eq(cohorts.qualificationId, qualificationId), eq(cohorts.rolling, true)))
    .orderBy(cohorts.startsOn);
const grantsOf = (cohortId: string) =>
  t.db.select({ userId: roleGrants.userId, role: roleGrants.role }).from(roleGrants).where(eq(roleGrants.cohortId, cohortId));

describe("monthly group settings", () => {
  it("refuses unpaid courses, a missing accredited duration and no facilitator", async () => {
    const s = await setup();
    await expect(saveMonthlySettings(s.ctx, s.actor, { ...s.base, durationDays: null })).rejects.toThrow(/Skills Programme/);
    await expect(saveMonthlySettings(s.ctx, s.actor, { ...s.base, facilitatorIds: [] })).rejects.toThrow(/facilitator/);
    await expect(saveMonthlySettings(s.ctx, s.actor, { ...s.base, durationDays: 0 })).rejects.toThrow(/whole number/);
    await t.db.update(qualifications).set({ priceCents: null }).where(eq(qualifications.id, s.qualificationId));
    await expect(saveMonthlySettings(s.ctx, s.actor, s.base)).rejects.toThrow(/paid courses/);
    expect(await groupsOf(s.qualificationId)).toHaveLength(0);
  });

  it("is for SDP admins only", async () => {
    const s = await setup();
    const { actor } = await actorFor(s.ctx, s.f1.id);
    await expect(saveMonthlySettings(s.ctx, actor, s.base)).rejects.toMatchObject({ decision: { result: "forbidden" } });
  });

  it("creates the next two groups with staff and an assessment window, and audits", async () => {
    const s = await setup();
    await saveMonthlySettings(s.ctx, s.actor, s.base);
    const groups = await groupsOf(s.qualificationId);
    expect(groups.map((g) => [g.startsOn, g.endsOn])).toEqual([
      ["2027-02-01", "2027-03-17"],
      ["2027-03-01", "2027-04-14"],
    ]);
    expect(groups[0]!.name).toMatch(/^Feb\.? 2027$/);
    const grants = await grantsOf(groups[0]!.id);
    expect(grants).toEqual(
      expect.arrayContaining([
        { userId: s.f1.id, role: "facilitator" },
        { userId: s.assessor.id, role: "assessor" },
        { userId: s.moderator.id, role: "moderator" },
      ]),
    );
    const [w] = await t.db.select().from(assessmentSchedules).where(eq(assessmentSchedules.cohortId, groups[0]!.id));
    expect(w).toMatchObject({ blueprintId: s.world.blueprint.id });
    expect(w!.opensAt.toISOString()).toBe("2027-01-31T22:00:00.000Z"); // 00:00 SAST on 1 Feb
    expect(w!.closesAt.toISOString()).toBe("2027-03-17T22:00:00.000Z"); // end of 17 Mar SAST
    expect(await auditActions(t.db, s.admin.id)).toContain("admin.course.monthly_settings");

    const panel = await getMonthlyPanel(s.ctx, s.actor, s.qualificationId);
    expect(panel?.groups.map((g) => [g.name, g.learners, g.cap])).toEqual([
      [groups[0]!.name, 0, 20],
      [groups[1]!.name, 0, 20],
    ]);
  });

  it("the nightly job only adds what is missing", async () => {
    const s = await setup();
    await saveMonthlySettings(s.ctx, s.actor, s.base);
    const again = await ensureAllGroups(s.ctx);
    expect(again.created).toBe(0);
    // A month later the job adds April and keeps one window per group.
    await ensureAllGroups(at("2027-02-10T08:00:00Z"));
    const groups = await groupsOf(s.qualificationId);
    expect(groups.map((g) => g.startsOn)).toEqual(["2027-02-01", "2027-03-01", "2027-04-05"]);
    for (const g of groups) {
      expect(await t.db.select().from(assessmentSchedules).where(eq(assessmentSchedules.cohortId, g.id))).toHaveLength(1);
    }
  });

  it("applies staff changes to groups that haven't started; a running group keeps its staff", async () => {
    const s = await setup();
    await saveMonthlySettings(s.ctx, s.actor, s.base);
    // 10 Feb: the February group is running, March hasn't started.
    const feb10 = at("2027-02-10T08:00:00Z");
    const { actor } = await actorFor(feb10, s.admin.id);
    await saveMonthlySettings(feb10, actor, { ...s.base, facilitatorIds: [s.f2.id], assessorId: s.f1.id });
    const [feb, mar] = await groupsOf(s.qualificationId);
    expect(await grantsOf(feb!.id)).toEqual(
      expect.arrayContaining([
        { userId: s.f1.id, role: "facilitator" },
        { userId: s.assessor.id, role: "assessor" },
      ]),
    );
    const marGrants = await grantsOf(mar!.id);
    expect(marGrants).toEqual(
      expect.arrayContaining([
        { userId: s.f2.id, role: "facilitator" },
        { userId: s.f1.id, role: "assessor" },
        { userId: s.moderator.id, role: "moderator" },
      ]),
    );
    expect(marGrants).toHaveLength(3);
  });

  it("turning monthly off keeps existing groups and stops new ones", async () => {
    const s = await setup();
    await saveMonthlySettings(s.ctx, s.actor, s.base);
    await saveMonthlySettings(s.ctx, s.actor, { ...s.base, monthly: false });
    await ensureAllGroups(at("2027-03-10T08:00:00Z"));
    expect((await groupsOf(s.qualificationId)).map((g) => g.startsOn)).toEqual(["2027-02-01", "2027-03-01"]);
  });
});
