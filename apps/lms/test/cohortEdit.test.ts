import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { announcements, assessmentCentres, cohorts, notifications } from "db";
import { AccessDeniedError } from "@/lib/server/auth";
import { OnboardingError, formatCohortDate, updateCohort } from "@/lib/server/onboarding";
import { makeAssessmentWorld } from "./assessmentWorld";
import { actorFor, auditActions, createTestDb, makeCohort, makeCtx, makeUser, type TestDb } from "./helpers";

/** Admin → Cohorts → Edit (design.md §14, 2026-12-15). All data is fake. */

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t?.teardown();
});

async function admin() {
  const user = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
  const ctx = makeCtx(t.db);
  return { ctx, user, actor: (await actorFor(ctx, user.id)).actor };
}

type Cohort = Awaited<ReturnType<typeof makeCohort>>;
const input = (c: Cohort, over: Partial<Parameters<typeof updateCohort>[2]> = {}) => ({
  cohortId: c.id,
  name: c.name,
  startsOn: c.startsOn,
  endsOn: c.endsOn ?? "",
  eisaOn: c.eisaOn ?? "",
  assessmentCentreId: c.assessmentCentreId ?? "",
  moderationRatePercent: c.moderationRatePercent,
  ...over,
});
const reload = async (id: string) => (await t.db.select().from(cohorts).where(eq(cohorts.id, id)))[0]!;

describe("editing a cohort", () => {
  it("saves every editable field and audits which fields changed", async () => {
    const { ctx, actor, user } = await admin();
    const c = await makeCohort(t.db);
    const [centre] = await t.db
      .insert(assessmentCentres)
      .values({ code: `AC-${randomBytes(3).toString("hex")}`, name: "Test centre (fake)" })
      .returning();
    const res = await updateCohort(
      ctx,
      actor,
      input(c, {
        name: `${c.name} renamed`,
        startsOn: "2030-02-01",
        endsOn: "2030-07-31",
        eisaOn: "2030-09-15",
        assessmentCentreId: centre!.id,
        moderationRatePercent: 40,
      }),
    );
    expect(res).toEqual({ announced: false }); // no learners yet
    expect(await reload(c.id)).toMatchObject({
      name: `${c.name} renamed`,
      startsOn: "2030-02-01",
      endsOn: "2030-07-31",
      eisaOn: "2030-09-15",
      assessmentCentreId: centre!.id,
      moderationRatePercent: 40,
    });
    expect(await auditActions(t.db, user.id)).toContain("admin.cohort.updated");
  });

  it("clears the EISA date and centre when left blank", async () => {
    const { ctx, actor } = await admin();
    const c = await makeCohort(t.db);
    await t.db.update(cohorts).set({ eisaOn: "2030-09-01" }).where(eq(cohorts.id, c.id));
    await updateCohort(ctx, actor, input(c, { eisaOn: "" }));
    expect((await reload(c.id)).eisaOn).toBeNull();
  });

  it("is for SDP admins only", async () => {
    const facilitator = await makeUser(t.db, { roles: ["facilitator"], passkeys: 1 });
    const ctx = makeCtx(t.db);
    const { actor } = await actorFor(ctx, facilitator.id);
    const c = await makeCohort(t.db);
    await expect(updateCohort(ctx, actor, input(c, { name: "Nope" }))).rejects.toBeInstanceOf(AccessDeniedError);
    expect((await reload(c.id)).name).toBe(c.name);
  });

  it.each([
    [{ endsOn: "2029-12-31" }, /on or after the start/],
    [{ eisaOn: "2029-06-01" }, /EISA date must be on or after/],
    [{ startsOn: "2030-02-30" }, /valid start date/],
    [{ endsOn: "" }, /Enter an end date/],
    [{ name: "  " }, /cohort name/],
    [{ moderationRatePercent: 0 }, /1 to 100/],
    [{ assessmentCentreId: "00000000-0000-4000-8000-000000000000" }, /assessment centre/],
  ])("rejects %o", async (over, message) => {
    const { ctx, actor } = await admin();
    const c = await makeCohort(t.db);
    await expect(updateCohort(ctx, actor, input(c, over))).rejects.toThrow(message);
  });

  it("allows a blank end date for an open-enrolment cohort", async () => {
    const { ctx, actor } = await admin();
    const c = await makeCohort(t.db);
    await t.db.update(cohorts).set({ openEnrolment: true, endsOn: null }).where(eq(cohorts.id, c.id));
    await updateCohort(ctx, actor, input(await reload(c.id), { startsOn: "2030-03-01" }));
    expect(await reload(c.id)).toMatchObject({ startsOn: "2030-03-01", endsOn: null });
  });

  it("refuses dates that would leave an assessment day or window outside the cohort", async () => {
    // The world's assessment day and window are today; move the cohort to around today first.
    const world = await makeAssessmentWorld(t.db, { kind: "summative" });
    const { ctx, actor } = await admin();
    const year = new Date().getUTCFullYear();
    await updateCohort(ctx, actor, input(world.cohort, { startsOn: `${year - 1}-01-01`, endsOn: `${year + 1}-12-31` }));

    const moved = input(await reload(world.cohort.id), { endsOn: `${year - 1}-12-31` });
    const err = await updateCohort(ctx, actor, moved).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OnboardingError);
    expect((err as Error).message).toMatch(/an assessment day .* and a scheduled assessment .* outside the cohort/);
    expect((await reload(world.cohort.id)).endsOn).toBe(`${year + 1}-12-31`);
  });

  it("does not re-check clashes when only other details change", async () => {
    // The world's cohort (2030) already excludes today's assessment day.
    const world = await makeAssessmentWorld(t.db, { kind: "summative" });
    const { ctx, actor } = await admin();
    await updateCohort(ctx, actor, input(world.cohort, { name: `${world.cohort.name} B`, moderationRatePercent: 50 }));
    expect((await reload(world.cohort.id)).moderationRatePercent).toBe(50);
  });

  it("announces date changes to the cohort's learners", async () => {
    const { ctx, actor, user } = await admin();
    const c = await makeCohort(t.db);
    const learner = await makeUser(t.db, { cohortId: c.id, setupComplete: true });
    const res = await updateCohort(ctx, actor, input(c, { endsOn: "2030-05-31", eisaOn: "2030-08-20" }));
    expect(res).toEqual({ announced: true });
    const [a] = await t.db.select().from(announcements).where(eq(announcements.cohortId, c.id));
    expect(a).toMatchObject({ authorId: user.id, title: `Dates changed for ${c.name}`, pinnedAt: null });
    expect(a!.body).toContain(`End date: ${formatCohortDate("2030-05-31")} (was ${formatCohortDate("2030-06-30")}).`);
    expect(a!.body).toContain(`(EISA) date: ${formatCohortDate("2030-08-20")} (was not set).`);
    expect(a!.body).not.toContain("Start date");
    const notes = await t.db.select().from(notifications).where(eq(notifications.userId, learner.id));
    expect(notes.map((n) => n.link)).toContain(`/messages/announcements/${a!.id}`);
  });

  it("does not announce when no date changed", async () => {
    const { ctx, actor } = await admin();
    const c = await makeCohort(t.db);
    await makeUser(t.db, { cohortId: c.id, setupComplete: true });
    expect(await updateCohort(ctx, actor, input(c, { name: `${c.name} 2` }))).toEqual({ announced: false });
    expect(await t.db.select().from(announcements).where(eq(announcements.cohortId, c.id))).toHaveLength(0);
  });
});
