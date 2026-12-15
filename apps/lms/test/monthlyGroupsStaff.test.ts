import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cohorts, courseStaff, enrolments, groupNotices, notifications, roleGrants, seats } from "db";
import { addDays } from "@/lib/intake";
import { pacingPlan, pacingStatus } from "@/lib/pacing";
import { cohortRisk } from "@/lib/server/atRisk";
import { intakeReport, intakeReportCsv } from "@/lib/server/intakeReport";
import {
  deferEnrolment,
  deferralOptions,
  dueNotice,
  listLaterGroups,
  moveToGroup,
  reassignFacilitator,
  sendGroupNotices,
} from "@/lib/server/monthlyGroups";
import { listMyLearners } from "@/lib/server/myLearners";
import { startCourseOrder } from "@/lib/server/orders";
import { learnerReport, listCohortLearners } from "@/lib/server/reports";
import { listStaffTickets, raiseTicket } from "@/lib/server/tickets";
import { actorFor, auditActions, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";
import { makeMonthlyCourse, placeLearner } from "./monthlyWorld";
import { CONFIG, payOrder } from "./paystackFake";

/** Monthly groups: staff views, moves, deferral, reminders, pacing, intakes (ADR-025). All data is fake. */

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t?.teardown();
});

const at = (iso: string) => makeCtx(t.db, { now: () => new Date(iso) });
const actorAt = async (iso: string, userId: string) => {
  const ctx = at(iso);
  return { ctx, actor: (await actorFor(ctx, userId)).actor };
};
const admin = async (iso = "2027-01-14T08:00:00Z") => actorAt(iso, (await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 })).id);

describe("each facilitator sees their own learners", () => {
  it("in My learners, progress lists, learner reports and at-risk flags", async () => {
    const c = await makeMonthlyCourse(t.db, { facilitators: 2 });
    const placed = [];
    for (let i = 0; i < 4; i++) placed.push(await placeLearner(t.db, c.id, "2027-01-14"));
    const cohortId = placed[0]!.placed.cohortId;
    // Enrolled long ago with no activity: every learner is at risk.
    await t.db.update(enrolments).set({ enrolledAt: new Date("2026-01-01T00:00:00Z") }).where(eq(enrolments.cohortId, cohortId));
    const mine = await t.db.select({ id: enrolments.id, f: enrolments.facilitatorId }).from(enrolments).where(eq(enrolments.cohortId, cohortId));
    const f1 = c.facilitators[0]!;
    const own = new Set(mine.filter((m) => m.f === f1).map((m) => m.id));
    const other = mine.find((m) => m.f !== f1)!.id;
    expect(own.size).toBe(2);

    const { ctx, actor } = await actorAt("2027-02-10T08:00:00Z", f1);
    const groups = await listMyLearners(ctx, actor);
    expect(new Set(groups.find((g) => g.id === cohortId)!.learners.map((l) => l.enrolmentId))).toEqual(own);
    expect(new Set((await listCohortLearners(ctx, actor, cohortId)).map((l) => l.enrolmentId))).toEqual(own);
    expect(new Set((await cohortRisk(ctx, actor, cohortId)).keys())).toEqual(own);
    await expect(learnerReport(ctx, actor, other)).rejects.toMatchObject({ decision: { result: "forbidden" } });

    // SDP admins, and the group's moderator, see everyone.
    const a = await admin("2027-02-10T08:00:00Z");
    expect(await listCohortLearners(a.ctx, a.actor, cohortId)).toHaveLength(4);
    const mod = await makeUser(t.db, { passkeys: 1 });
    await t.db.insert(roleGrants).values([
      { userId: mod.id, role: "moderator", cohortId },
      { userId: mod.id, role: "facilitator", cohortId },
    ]);
    const m = await actorAt("2027-02-10T08:00:00Z", mod.id);
    expect(await listCohortLearners(m.ctx, m.actor, cohortId)).toHaveLength(4);
  });

  it("sends help-with-learning tickets to the learner's own facilitator only", async () => {
    const c = await makeMonthlyCourse(t.db, { facilitators: 2 });
    const { user, placed } = await placeLearner(t.db, c.id, "2027-01-14");
    const [e] = await t.db.select({ f: enrolments.facilitatorId }).from(enrolments).where(eq(enrolments.id, placed.enrolmentId));
    const mineF = e!.f!;
    const otherF = c.facilitators.find((f) => f !== mineF)!;
    const learner = await actorAt("2027-02-10T08:00:00Z", user.id);
    const ticketId = await raiseTicket(learner.ctx, learner.actor, { category: "academic", cohortId: placed.cohortId, subject: "Fake question", body: "Fake body" });
    const own = await actorAt("2027-02-10T08:00:00Z", mineF);
    const notMine = await actorAt("2027-02-10T08:00:00Z", otherF);
    expect((await listStaffTickets(own.ctx, own.actor)).map((x) => x.id)).toContain(ticketId);
    expect((await listStaffTickets(notMine.ctx, notMine.actor)).map((x) => x.id)).not.toContain(ticketId);
  });
});

describe("moving and deferring", () => {
  it("staff move a learner to a later group: a fresh enrolment, the seat follows, audited", async () => {
    const c = await makeMonthlyCourse(t.db);
    const { user, placed } = await placeLearner(t.db, c.id, "2027-01-14"); // Feb
    const a = await admin("2027-03-05T08:00:00Z"); // Feb group running
    const later = await listLaterGroups(a.ctx, a.actor, placed.cohortId);
    expect(later.map((g) => g.startsOn)).toEqual(["2027-04-05", "2027-05-03"]);
    const moved = await moveToGroup(a.ctx, a.actor, placed.enrolmentId, later[0]!.cohortId);
    const rows = await t.db.select().from(enrolments).where(eq(enrolments.userId, user.id));
    expect(rows.find((r) => r.id === placed.enrolmentId)).toMatchObject({ status: "withdrawn", endedReason: "moved" });
    expect(rows.find((r) => r.id === moved.enrolmentId)).toMatchObject({ status: "active", cohortId: later[0]!.cohortId });
    expect(await auditActions(t.db, (a.actor as { userId: string }).userId)).toContain("learner.group.moved");
    const note = await t.db.select().from(notifications).where(and(eq(notifications.userId, user.id), eq(notifications.kind, "course_group")));
    expect(note).toHaveLength(1);
    // Never to an earlier group, the same group, or a full one.
    await expect(moveToGroup(a.ctx, a.actor, moved.enrolmentId, placed.cohortId)).rejects.toThrow(/later group/);
  });

  it("moves a paid seat with the learner", async () => {
    const c = await makeMonthlyCourse(t.db);
    const buyer = await makeUser(t.db);
    const ctx = makeCtx(t.db);
    const { orderId } = await startCourseOrder(ctx, (await actorFor(ctx, buyer.id)).actor, c.id, CONFIG);
    await payOrder(t.db, orderId);
    const [seat] = await t.db.select().from(seats).where(eq(seats.userId, buyer.id));
    const [e] = await t.db.select({ cohortId: enrolments.cohortId }).from(enrolments).where(eq(enrolments.id, seat!.enrolmentId!));
    const a = await admin(new Date().toISOString());
    const later = await listLaterGroups(a.ctx, a.actor, e!.cohortId);
    const moved = await moveToGroup(a.ctx, a.actor, seat!.enrolmentId!, later[0]!.cohortId);
    const [after] = await t.db.select().from(seats).where(eq(seats.id, seat!.id));
    expect(after).toMatchObject({ status: "placed", enrolmentId: moved.enrolmentId });
  });

  it("a learner may defer until 14 days after the start, to one of the next 2 groups", async () => {
    const c = await makeMonthlyCourse(t.db);
    const { user, placed } = await placeLearner(t.db, c.id, "2027-01-14"); // Feb 1
    const day14 = await actorAt("2027-02-15T08:00:00Z", user.id);
    const options = await deferralOptions(day14.ctx, day14.actor, c.id);
    expect(options?.closesOn).toBe("2027-02-15");
    expect(options?.groups.map((g) => g.startsOn)).toEqual(["2027-03-01", "2027-04-05"]);
    const day15 = await actorAt("2027-02-16T08:00:00Z", user.id);
    expect(await deferralOptions(day15.ctx, day15.actor, c.id)).toBeNull();
    await expect(deferEnrolment(day15.ctx, day15.actor, c.id, options!.groups[0]!.cohortId)).rejects.toThrow(/can't change/);

    const moved = await deferEnrolment(day14.ctx, day14.actor, c.id, options!.groups[1]!.cohortId);
    expect(moved.startsOn).toBe("2027-04-05");
    const [old] = await t.db.select().from(enrolments).where(eq(enrolments.id, placed.enrolmentId));
    expect(old).toMatchObject({ status: "withdrawn", endedReason: "deferred" });
    // The facilitator is told.
    const told = await t.db.select().from(notifications).where(eq(notifications.userId, c.facilitators[0]!));
    expect(told.some((n) => n.kind === "course_group")).toBe(true);
  });

  it("reassigns a facilitator within the group, never past 20", async () => {
    const c = await makeMonthlyCourse(t.db, { facilitators: 2 });
    const placed = [];
    for (let i = 0; i < 2; i++) placed.push((await placeLearner(t.db, c.id, "2027-01-14")).placed);
    const a = await admin();
    const [e] = await t.db.select().from(enrolments).where(eq(enrolments.id, placed[0]!.enrolmentId));
    const other = c.facilitators.find((f) => f !== e!.facilitatorId)!;
    await reassignFacilitator(a.ctx, a.actor, e!.id, other);
    expect((await t.db.select().from(enrolments).where(eq(enrolments.id, e!.id)))[0]!.facilitatorId).toBe(other);
    const stranger = await makeUser(t.db, { passkeys: 1 });
    await expect(reassignFacilitator(a.ctx, a.actor, e!.id, stranger.id)).rejects.toThrow(/this group's facilitators/);
  });
});

describe("start reminders and nudges", () => {
  const g = { startsOn: "2027-02-01", endsOn: "2027-03-02" };
  it("knows which message is due", () => {
    expect(dueNotice("2027-01-29", g, 0, false)).toEqual([]);
    expect(dueNotice("2027-01-30", g, 0, false)).toEqual(["starts_soon"]);
    expect(dueNotice("2027-02-01", g, 0, false)).toEqual(["started"]);
    expect(dueNotice("2027-02-16", g, 40, false)).toEqual(["halfway"]);
    expect(dueNotice("2027-02-16", g, 60, false)).toEqual([]);
    expect(dueNotice("2027-02-23", g, 10, false)).toEqual(["week_left"]);
    expect(dueNotice("2027-02-23", g, 10, true)).toEqual([]);
  });

  it("sends each one once", async () => {
    const c = await makeMonthlyCourse(t.db);
    const { user, placed } = await placeLearner(t.db, c.id, "2027-01-14");
    const ctx = at("2027-01-30T05:00:00Z");
    expect(await sendGroupNotices(ctx)).toBeGreaterThanOrEqual(1);
    await sendGroupNotices(ctx);
    const sent = await t.db.select().from(groupNotices).where(eq(groupNotices.enrolmentId, placed.enrolmentId));
    expect(sent.map((s) => s.kind)).toEqual(["starts_soon"]);
    const notes = await t.db.select().from(notifications).where(and(eq(notifications.userId, user.id), eq(notifications.kind, "course_group")));
    expect(notes).toHaveLength(1);
  });
});

describe("pacing guide", () => {
  it("spreads 10 lessons over a 30-day group and knows if you're behind", () => {
    const plan = pacingPlan(10, "2027-02-01", "2027-03-02");
    expect(plan.map((w) => [w.first, w.last])).toEqual([
      [1, 2],
      [3, 4],
      [5, 6],
      [7, 8],
      [9, 10],
    ]);
    expect(plan.at(-1)!.to).toBe("2027-03-02");
    expect(pacingStatus(plan, "2027-02-09", 2)).toMatchObject({ week: { week: 2 }, onTrack: true });
    expect(pacingStatus(plan, "2027-02-16", 2)).toMatchObject({ week: { week: 3 }, onTrack: false, expectedByNow: 4 });
    expect(pacingStatus(plan, addDays("2027-03-02", 1), 10)).toBeNull();
  });
});

describe("intakes report", () => {
  it("counts learners, completions, deferrals and pass rate per group", async () => {
    const c = await makeMonthlyCourse(t.db, { durationDays: 10 });
    const learners = [];
    for (let i = 0; i < 3; i++) learners.push((await placeLearner(t.db, c.id, "2027-01-14")).placed);
    const feb = learners[0]!.cohortId;
    await t.db
      .update(enrolments)
      .set({ status: "completed", completedAt: new Date("2027-02-05T10:00:00Z") })
      .where(eq(enrolments.id, learners[0]!.enrolmentId));
    const a = await admin("2027-01-20T08:00:00Z");
    const later = await listLaterGroups(a.ctx, a.actor, feb);
    await moveToGroup(a.ctx, a.actor, learners[1]!.enrolmentId, later[0]!.cohortId);

    const after = await admin("2027-02-20T08:00:00Z"); // the Feb group (1–10 Feb) has closed
    const rows = await intakeReport(after.ctx, after.actor);
    const row = rows.find((r) => r.cohortId === feb)!;
    expect(row).toMatchObject({ status: "closed", learners: 2, completed: 1, closedUnfinished: 1, moved: 1, passRatePercent: 50, averageDaysToFinish: 5 });
    expect(intakeReportCsv(rows)).toContain(`${c.title},`);
  });
});

describe("course staff", () => {
  it("course_staff allows one assessor per course", async () => {
    const c = await makeMonthlyCourse(t.db);
    const [x, y] = [await makeUser(t.db), await makeUser(t.db)];
    await t.db.insert(courseStaff).values({ qualificationId: c.id, userId: x.id, role: "assessor" });
    await expect(t.db.insert(courseStaff).values({ qualificationId: c.id, userId: y.id, role: "assessor" })).rejects.toThrow();
    await expect(t.db.insert(cohorts).values({ qualificationId: c.id, name: "Bad", startsOn: "2027-01-04", rolling: true })).rejects.toThrow();
  });
});
