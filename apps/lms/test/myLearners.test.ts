import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { roleGrants } from "db";
import { AccessDeniedError } from "@/lib/server/auth";
import { listMyLearners } from "@/lib/server/myLearners";
import { actorFor, createTestDb, makeCohort, makeCtx, makeUser, type TestDb } from "./helpers";

// Staff → My learners (design.md §14, 2026-12-08). All data is fake.

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t?.teardown();
});

async function staffWith(grants: { role: "facilitator" | "assessor" | "moderator"; cohortId: string | null }[]) {
  const u = await makeUser(t.db, { passkeys: 1 });
  for (const g of grants) await t.db.insert(roleGrants).values({ userId: u.id, ...g });
  return (await actorFor(makeCtx(t.db), u.id)).actor;
}

describe("listMyLearners", () => {
  it("lists only learners in the viewer's cohorts, with their roles there, and no other staff", async () => {
    const mine = await makeCohort(t.db);
    const other = await makeCohort(t.db);
    const a = await makeUser(t.db, { cohortId: mine.id });
    const b = await makeUser(t.db, { cohortId: other.id });
    const assessor = await staffWith([{ role: "assessor", cohortId: mine.id }]);

    const res = await listMyLearners(makeCtx(t.db), assessor);
    expect(res.map((c) => c.id)).toEqual([mine.id]);
    expect(res[0]!.myRoles).toEqual(["assessor"]);
    expect(res[0]!.canReport).toBe(false);
    const names = res.flatMap((c) => c.learners.map((l) => l.name));
    expect(names).toContain(a.displayName);
    expect(names).not.toContain(b.displayName);
    expect(JSON.stringify(res)).not.toContain(a.email);
  });

  it("an 'All cohorts' moderator and SDP admins see every cohort; facilitators can open reports", async () => {
    const c1 = await makeCohort(t.db);
    const c2 = await makeCohort(t.db);
    await makeUser(t.db, { cohortId: c1.id });
    await makeUser(t.db, { cohortId: c2.id });
    const moderator = await staffWith([{ role: "moderator", cohortId: null }]);
    const ids = (await listMyLearners(makeCtx(t.db), moderator)).map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining([c1.id, c2.id]));

    const admin = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
    const adminActor = (await actorFor(makeCtx(t.db), admin.id)).actor;
    const asAdmin = await listMyLearners(makeCtx(t.db), adminActor);
    expect(asAdmin.map((c) => c.id)).toEqual(expect.arrayContaining([c1.id, c2.id]));
    expect(asAdmin.every((c) => c.canReport)).toBe(true);

    const facilitator = await staffWith([{ role: "facilitator", cohortId: c1.id }]);
    const asFac = await listMyLearners(makeCtx(t.db), facilitator);
    expect(asFac).toHaveLength(1);
    expect(asFac[0]).toMatchObject({ id: c1.id, myRoles: ["facilitator"], canReport: true });
  });

  it("learners and staff without cohorts get nothing or are refused", async () => {
    const learner = await makeUser(t.db, { passkeys: 1 });
    const actor = (await actorFor(makeCtx(t.db), learner.id)).actor;
    await expect(listMyLearners(makeCtx(t.db), actor)).rejects.toBeInstanceOf(AccessDeniedError);
  });
});
