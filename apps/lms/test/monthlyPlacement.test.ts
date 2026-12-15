import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cohorts, enrolments, seats } from "db";
import { nextStartAfter, nextStartOn, sastToday } from "@/lib/intake";
import { saveBundle, setBundlePublished, startBundleOrder } from "@/lib/server/bundles";
import { LearningError, requireEnrolment } from "@/lib/server/learning";
import { nextOpenStart, releaseWaitingSeats } from "@/lib/server/monthlyGroups";
import { listPaidSeats, startCourseOrder } from "@/lib/server/orders";
import { actorFor, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";
import { makeMonthlyCourse, placeLearner } from "./monthlyWorld";
import { CONFIG, payOrder } from "./paystackFake";

/** Monthly groups, placement and access (ADR-025, design.md §14 2026-12-15). All data is fake. */

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t?.teardown();
});

let n = 0;
const tag = () => `${Date.now().toString(36)}${(n++).toString(36)}`;
const monthlyCourse = (opts: Parameters<typeof makeMonthlyCourse>[1] = {}) => makeMonthlyCourse(t.db, opts);

const enrolmentsOf = (userId: string, qualificationId: string) =>
  t.db
    .select({ id: enrolments.id, status: enrolments.status, facilitatorId: enrolments.facilitatorId, startsOn: cohorts.startsOn, rolling: cohorts.rolling, cohortId: cohorts.id })
    .from(enrolments)
    .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
    .where(and(eq(enrolments.userId, userId), eq(cohorts.qualificationId, qualificationId)));

async function place(qualificationId: string, from: string) {
  const r = await placeLearner(t.db, qualificationId, from);
  return { user: r.user, placed: r.placed as typeof r.placed | null };
}

describe("buying a course with monthly groups", () => {
  it("puts the buyer of a short course in the next group, not the open cohort", async () => {
    const c = await monthlyCourse();
    const ctx = makeCtx(t.db);
    const u = await makeUser(t.db);
    const { actor } = await actorFor(ctx, u.id);
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    await payOrder(t.db, orderId);
    const mine = await enrolmentsOf(u.id, c.id);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ rolling: true, startsOn: nextStartOn(sastToday(new Date())), facilitatorId: c.facilitators[0] });
    const [seat] = await t.db.select().from(seats).where(eq(seats.userId, u.id));
    expect(seat).toMatchObject({ status: "placed", enrolmentId: mine[0]!.id });
  });

  it("places an accredited buyer automatically (no paid seat waiting for staff)", async () => {
    const c = await monthlyCourse({ kind: "accredited" });
    const ctx = makeCtx(t.db);
    const u = await makeUser(t.db);
    const { actor } = await actorFor(ctx, u.id);
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    await payOrder(t.db, orderId);
    expect(await enrolmentsOf(u.id, c.id)).toMatchObject([{ rolling: true }]);
    const admin = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
    const seatsForStaff = await listPaidSeats(ctx, (await actorFor(ctx, admin.id)).actor);
    expect(seatsForStaff.some((s) => s.qualificationId === c.id)).toBe(false);
  });

  it("shows the next start on the course page", async () => {
    const c = await monthlyCourse();
    const ctx = makeCtx(t.db, { now: () => new Date("2027-01-14T08:00:00Z") });
    expect(await nextOpenStart(ctx, c.id)).toEqual({ startsOn: "2027-02-01", fullStartsOn: null });
  });
});

describe("group cap and facilitator split", () => {
  it("takes 20 learners per facilitator; the 21st goes to the next month", async () => {
    const c = await monthlyCourse({ facilitators: 1 });
    for (let i = 0; i < 20; i++) expect((await place(c.id, "2027-01-14")).placed?.startsOn).toBe("2027-02-01");
    expect((await place(c.id, "2027-01-14")).placed?.startsOn).toBe("2027-03-01");
    const ctx = makeCtx(t.db, { now: () => new Date("2027-01-14T08:00:00Z") });
    expect(await nextOpenStart(ctx, c.id)).toEqual({ startsOn: "2027-03-01", fullStartsOn: "2027-02-01" });
  });

  it("shares learners evenly between facilitators (40 with 2)", async () => {
    const c = await monthlyCourse({ facilitators: 2 });
    const placed = [];
    for (let i = 0; i < 6; i++) placed.push((await place(c.id, "2027-01-14")).placed!);
    const rows = await t.db.select({ f: enrolments.facilitatorId }).from(enrolments).where(eq(enrolments.cohortId, placed[0]!.cohortId));
    const count = (id: string) => rows.filter((r) => r.f === id).length;
    expect([count(c.facilitators[0]!), count(c.facilitators[1]!)]).toEqual([3, 3]);
  });

  it("never overfills a group when payments arrive together", async () => {
    const c = await monthlyCourse({ facilitators: 1 });
    const results = await Promise.all(Array.from({ length: 24 }, () => place(c.id, "2027-01-14")));
    const starts = results.map((r) => r.placed?.startsOn);
    expect(starts.filter((s) => s === "2027-02-01")).toHaveLength(20);
    expect(starts.filter((s) => s === "2027-03-01")).toHaveLength(4);
  });

  it("leaves the seat for staff when the course has no facilitator", async () => {
    const c = await monthlyCourse({ facilitators: 0 });
    expect((await place(c.id, "2027-01-14")).placed).toBeNull();
  });
});

describe("bundles run in order", () => {
  async function bundleOf(courseIds: string[]) {
    const ctx = makeCtx(t.db);
    const a = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
    const { actor } = await actorFor(ctx, a.id);
    const noStore = { store: { head: async () => false, put: async () => undefined, remove: async () => undefined, read: async () => null } } as never;
    const { bundleId } = await saveBundle(ctx, actor, { bundleId: null, title: `Fake bundle ${tag()}`, summary: "Two fake courses", courseIds, coverAlt: "", coverFile: null, removeCover: false }, noStore);
    await setBundlePublished(ctx, actor, bundleId, true);
    return { bundleId, admin: actor };
  }

  it("starts the first course now and the next one in the group after finishing it", async () => {
    const a = await monthlyCourse();
    const b = await monthlyCourse();
    const { bundleId, admin } = await bundleOf([a.id, b.id]);
    const ctx = makeCtx(t.db);
    const u = await makeUser(t.db);
    const { actor } = await actorFor(ctx, u.id);
    const { orderId } = await startBundleOrder(ctx, actor, bundleId, CONFIG);
    await payOrder(t.db, orderId);

    const [ea] = await enrolmentsOf(u.id, a.id);
    expect(ea).toMatchObject({ rolling: true });
    expect(await enrolmentsOf(u.id, b.id)).toHaveLength(0);
    const [seatA] = await t.db.select().from(seats).where(and(eq(seats.userId, u.id), eq(seats.qualificationId, a.id)));
    const [seatB] = await t.db.select().from(seats).where(and(eq(seats.userId, u.id), eq(seats.qualificationId, b.id)));
    expect(seatB).toMatchObject({ status: "claimed", waitsForSeatId: seatA!.id });
    // Waiting bundle courses are not on staff's Paid seats list.
    expect((await listPaidSeats(ctx, admin)).some((s) => s.qualificationId === b.id)).toBe(false);

    // Not released while A is still running.
    expect(await releaseWaitingSeats(ctx)).toBe(0);
    // Finished A on 10 Feb 2027 → B starts in March's group.
    await t.db.update(enrolments).set({ status: "completed", completedAt: new Date("2027-02-10T09:00:00Z") }).where(eq(enrolments.id, ea!.id));
    const feb11 = makeCtx(t.db, { now: () => new Date("2027-02-11T04:00:00Z") });
    expect(await releaseWaitingSeats(feb11)).toBe(1);
    expect(await enrolmentsOf(u.id, b.id)).toMatchObject([{ rolling: true, startsOn: nextStartAfter("2027-02-10") }]);
    const [placedB] = await t.db.select().from(seats).where(eq(seats.id, seatB!.id));
    // waits_for_seat_id stays as a record of the bundle order; only claimed seats wait.
    expect(placedB).toMatchObject({ status: "placed", waitsForSeatId: seatA!.id });
  });

  it("also starts the next course when the previous group closed unfinished", async () => {
    const a = await monthlyCourse({ durationDays: 10 });
    const b = await monthlyCourse();
    const { bundleId } = await bundleOf([a.id, b.id]);
    const ctx = makeCtx(t.db);
    const u = await makeUser(t.db);
    const { actor } = await actorFor(ctx, u.id);
    const { orderId } = await startBundleOrder(ctx, actor, bundleId, CONFIG);
    await payOrder(t.db, orderId);
    const [ea] = await enrolmentsOf(u.id, a.id);
    const [g] = await t.db.select().from(cohorts).where(eq(cohorts.id, ea!.cohortId));
    const dayAfterClose = new Date(`${g!.endsOn}T12:00:00+02:00`);
    dayAfterClose.setUTCDate(dayAfterClose.getUTCDate() + 1);
    expect(await releaseWaitingSeats(makeCtx(t.db, { now: () => dayAfterClose }))).toBe(1);
    expect(await enrolmentsOf(u.id, b.id)).toMatchObject([{ startsOn: nextStartAfter(g!.endsOn!) }]);
  });
});

describe("access by group dates", () => {
  async function enrolled(now: string) {
    const c = await monthlyCourse({ durationDays: 30 });
    const { user, placed } = await place(c.id, "2027-01-14"); // Feb group: 1 Feb – 2 Mar 2027
    const ctx = makeCtx(t.db, { now: () => new Date(now) });
    const { actor } = await actorFor(ctx, user.id);
    return { c, ctx, actor, placed: placed! };
  }
  const blocked = (p: Promise<unknown>, code: string) => expect(p).rejects.toSatisfy((e) => e instanceof LearningError && e.code === code);

  it("before the start: only the first lesson, and the course page", async () => {
    const { c, ctx, actor } = await enrolled("2027-01-20T08:00:00Z");
    await expect(requireEnrolment(ctx, actor, c.id, { kind: "section", sectionId: c.firstSectionId })).resolves.toMatchObject({
      access: { phase: "waiting", startsOn: "2027-02-01" },
    });
    await blocked(requireEnrolment(ctx, actor, c.id, { kind: "section", sectionId: c.secondSectionId }), "group_waiting");
    await blocked(requireEnrolment(ctx, actor, c.id, { kind: "work" }), "group_waiting");
    await expect(requireEnrolment(ctx, actor, c.id, { kind: "outline" })).resolves.toBeTruthy();
  });

  it("while open: everything", async () => {
    const { c, ctx, actor } = await enrolled("2027-03-02T20:00:00Z"); // last day, 22:00 SAST
    await expect(requireEnrolment(ctx, actor, c.id, { kind: "section", sectionId: c.secondSectionId })).resolves.toMatchObject({
      access: { phase: "open", endsOn: "2027-03-02" },
    });
  });

  it("after the close: unfinished learners are locked out; completed keep results only", async () => {
    const { c, ctx, actor, placed } = await enrolled("2027-03-03T08:00:00Z");
    await blocked(requireEnrolment(ctx, actor, c.id, { kind: "section", sectionId: c.firstSectionId }), "group_closed");
    await blocked(requireEnrolment(ctx, actor, c.id, { kind: "results" }), "group_closed");
    await t.db.update(enrolments).set({ status: "completed", completedAt: new Date("2027-02-20T08:00:00Z") }).where(eq(enrolments.id, placed.enrolmentId));
    await expect(requireEnrolment(ctx, actor, c.id, { kind: "results" })).resolves.toMatchObject({ access: { phase: "closed", completed: true } });
    await blocked(requireEnrolment(ctx, actor, c.id, { kind: "section", sectionId: c.firstSectionId }), "group_closed");
  });
});
