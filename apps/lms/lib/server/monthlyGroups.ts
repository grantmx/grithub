import { and, asc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import {
  assessmentBlueprints,
  assessmentSchedules,
  bundleCourses,
  cohorts,
  courseStaff,
  enrolments,
  groupNotices,
  modules,
  qualifications,
  roleGrants,
  seats,
  users,
} from "db";
import type { AccessContext } from "@/lib/access";
import {
  LEARNERS_PER_FACILITATOR,
  MONTHS_AHEAD,
  addDays,
  deferralClosesOn,
  formatGroupDate,
  groupCap,
  groupDays,
  groupEndsOn,
  groupName,
  nextStartAfter,
  nextStartOn,
  sastToday,
  startsFrom,
} from "@/lib/intake";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { ADMIN, OnboardingError } from "./onboarding";
import { notify } from "./notify";
import { enrolOnOpenCohort } from "./seats";

/**
 * Monthly groups for paid courses (ADR-025, design.md §14 2026-12-15).
 * A course with intake "monthly" gets a rolling cohort for every 1st-Monday
 * start; the nightly job keeps the next MONTHS_AHEAD starts ready. Each group
 * gets the course's standing staff (course_staff) as role grants and an
 * assessment window for every published final or formative blueprint that
 * spans the group's dates. Summative assessment days stay per group, by hand.
 */

type Db = ServerCtx["db"];
export type CourseStaffRole = "facilitator" | "assessor" | "moderator";
export const COURSE_STAFF_ROLES: readonly CourseStaffRole[] = ["facilitator", "assessor", "moderator"];

/** 00:00 SAST on a date, as an instant. */
const sastMidnight = (ymd: string) => new Date(`${ymd}T00:00:00+02:00`);

export type MonthlyCourse = { id: string; title: string; durationDays: number | null; kind: "accredited" | "short_course" };

async function monthlyCourses(db: Db, qualificationId?: string): Promise<MonthlyCourse[]> {
  return db
    .select({ id: qualifications.id, title: qualifications.title, durationDays: qualifications.durationDays, kind: qualifications.kind })
    .from(qualifications)
    .where(
      and(
        eq(qualifications.intake, "monthly"),
        isNull(qualifications.archivedAt),
        qualificationId ? eq(qualifications.id, qualificationId) : undefined,
      ),
    );
}

/**
 * Create any missing groups for the course's starts from `from` (inclusive),
 * `months` of them, then bring staff and assessment windows up to date on every
 * group that hasn't ended. Safe to run again: it only adds what is missing.
 * Returns the number of groups created.
 */
export async function ensureGroups(ctx: Pick<ServerCtx, "db" | "now">, course: MonthlyCourse, from: string, months = MONTHS_AHEAD): Promise<number> {
  let created = 0;
  for (const startsOn of startsFrom(from, months)) {
    if ((await groupAt(ctx.db, course, startsOn)).created) created++;
  }
  const today = sastToday(ctx.now());
  const live = await ctx.db
    .select({ id: cohorts.id, startsOn: cohorts.startsOn, endsOn: cohorts.endsOn })
    .from(cohorts)
    .where(and(eq(cohorts.qualificationId, course.id), eq(cohorts.rolling, true), gte(cohorts.endsOn, today)));
  for (const g of live) {
    // Staff changes apply to groups that haven't started (or start today); a running group keeps its staff.
    if (g.startsOn >= today) await syncGroupStaff(ctx.db, course.id, g.id);
    await syncGroupSchedules(ctx.db, course.id, g.id, g.startsOn, g.endsOn!);
  }
  return created;
}

/**
 * The course's group for a start date, created (with staff and assessment
 * windows) if it doesn't exist yet. If a hand-made cohort already uses the
 * month's name, the group is called "Feb 2027 (monthly)".
 */
async function groupAt(db: Db, course: MonthlyCourse, startsOn: string): Promise<{ id: string; endsOn: string; created: boolean }> {
  const find = async () =>
    (
      await db
        .select({ id: cohorts.id, endsOn: cohorts.endsOn })
        .from(cohorts)
        .where(and(eq(cohorts.qualificationId, course.id), eq(cohorts.rolling, true), eq(cohorts.startsOn, startsOn)))
    )[0];
  const existing = await find();
  if (existing) return { id: existing.id, endsOn: existing.endsOn!, created: false };
  const endsOn = groupEndsOn(startsOn, groupDays(course.durationDays));
  for (const name of [groupName(startsOn), `${groupName(startsOn)} (monthly)`]) {
    const [row] = await db
      .insert(cohorts)
      .values({ qualificationId: course.id, name, startsOn, endsOn, rolling: true })
      .onConflictDoNothing()
      .returning({ id: cohorts.id });
    if (row) {
      await syncGroupStaff(db, course.id, row.id);
      await syncGroupSchedules(db, course.id, row.id, startsOn, endsOn);
      return { id: row.id, endsOn, created: true };
    }
    const raced = await find(); // created at the same moment by another request
    if (raced) return { id: raced.id, endsOn: raced.endsOn!, created: false };
  }
  throw new Error("Could not create the monthly group.");
}

/** Make the group's teaching grants match the course's standing staff. */
async function syncGroupStaff(db: Db, qualificationId: string, cohortId: string): Promise<void> {
  const staff = await db
    .select({ userId: courseStaff.userId, role: courseStaff.role })
    .from(courseStaff)
    .where(eq(courseStaff.qualificationId, qualificationId));
  const current = await db
    .select({ id: roleGrants.id, userId: roleGrants.userId, role: roleGrants.role })
    .from(roleGrants)
    .where(and(eq(roleGrants.cohortId, cohortId), inArray(roleGrants.role, [...COURSE_STAFF_ROLES])));
  const key = (r: { userId: string; role: string }) => `${r.role}:${r.userId}`;
  const want = new Set(staff.map(key));
  const have = new Set(current.map(key));
  const stale = current.filter((g) => !want.has(key(g)));
  // Stale grants go first, so a changed assessor never clashes with the one-per-cohort rule.
  if (stale.length > 0) {
    await db.delete(roleGrants).where(inArray(roleGrants.id, stale.map((g) => g.id)));
  }
  const missing = staff.filter((s) => !have.has(key(s)));
  if (missing.length > 0) {
    await db
      .insert(roleGrants)
      .values(missing.map((s) => ({ userId: s.userId, role: s.role, cohortId })))
      .onConflictDoNothing();
  }
}

/** An assessment window over the whole group for each published final or formative blueprint. */
async function syncGroupSchedules(db: Db, qualificationId: string, cohortId: string, startsOn: string, endsOn: string): Promise<void> {
  const blueprints = await db
    .select({ id: assessmentBlueprints.id })
    .from(assessmentBlueprints)
    .innerJoin(modules, eq(modules.id, assessmentBlueprints.moduleId))
    .where(
      and(
        eq(modules.qualificationId, qualificationId),
        eq(assessmentBlueprints.status, "published"),
        sql`${assessmentBlueprints.kind}::text IN ('final', 'formative')`,
      ),
    );
  if (blueprints.length === 0) return;
  const scheduled = await db
    .select({ blueprintId: assessmentSchedules.blueprintId })
    .from(assessmentSchedules)
    .where(eq(assessmentSchedules.cohortId, cohortId));
  const have = new Set(scheduled.map((s) => s.blueprintId));
  const missing = blueprints.filter((b) => !have.has(b.id));
  if (missing.length === 0) return;
  await db.insert(assessmentSchedules).values(
    missing.map((b) => ({
      cohortId,
      blueprintId: b.id,
      opensAt: sastMidnight(startsOn),
      // Closes at the end of the group's last day.
      closesAt: sastMidnight(addDays(endsOn, 1)),
    })),
  );
}

/** Nightly: groups for every monthly course, MONTHS_AHEAD starts from today. */
export async function ensureAllGroups(ctx: Pick<ServerCtx, "db" | "now">): Promise<{ courses: number; created: number }> {
  const courses = await monthlyCourses(ctx.db);
  const today = sastToday(ctx.now());
  let created = 0;
  for (const c of courses) created += await ensureGroups(ctx, c, today);
  return { courses: courses.length, created };
}

// ---------------------------------------------------------------------------
// Admin: the course's "Monthly groups" panel
// ---------------------------------------------------------------------------

export type MonthlyPanel = {
  intake: "fixed" | "monthly";
  kind: "accredited" | "short_course";
  durationDays: number | null;
  days: number;
  staff: { userId: string; name: string; role: CourseStaffRole }[];
  candidates: { userId: string; name: string }[];
  groups: {
    id: string;
    name: string;
    startsOn: string;
    endsOn: string;
    learners: number;
    cap: number;
    eisaOn: string | null;
    assessmentCentreId: string | null;
    moderationRatePercent: number;
    qualificationTitle: string;
  }[];
};

export async function getMonthlyPanel(ctx: ServerCtx, actor: AccessContext | null, qualificationId: string): Promise<MonthlyPanel | null> {
  await authorize(ctx, actor, ADMIN, "admin.monthlyGroups.view");
  const [course] = await ctx.db
    .select({ intake: qualifications.intake, kind: qualifications.kind, durationDays: qualifications.durationDays, title: qualifications.title })
    .from(qualifications)
    .where(eq(qualifications.id, qualificationId));
  if (!course) return null;
  const staff = await ctx.db
    .select({ userId: courseStaff.userId, name: users.displayName, role: courseStaff.role })
    .from(courseStaff)
    .innerJoin(users, eq(users.id, courseStaff.userId))
    .where(eq(courseStaff.qualificationId, qualificationId))
    .orderBy(asc(users.displayName));
  // Anyone who already holds a staff role for teaching (any cohort, or global).
  const candidates = await ctx.db
    .selectDistinct({ userId: users.id, name: users.displayName })
    .from(roleGrants)
    .innerJoin(users, eq(users.id, roleGrants.userId))
    .where(and(inArray(roleGrants.role, [...COURSE_STAFF_ROLES]), eq(users.status, "active")))
    .orderBy(asc(users.displayName));
  const facilitators = staff.filter((s) => s.role === "facilitator").length;
  const today = sastToday(ctx.now());
  const groups = await ctx.db
    .select({
      id: cohorts.id,
      name: cohorts.name,
      startsOn: cohorts.startsOn,
      endsOn: cohorts.endsOn,
      eisaOn: cohorts.eisaOn,
      assessmentCentreId: cohorts.assessmentCentreId,
      moderationRatePercent: cohorts.moderationRatePercent,
      learners: sql<number>`(select count(*)::int from enrolments e where e.cohort_id = "cohorts"."id" and e.status <> 'withdrawn')`,
    })
    .from(cohorts)
    .where(and(eq(cohorts.qualificationId, qualificationId), eq(cohorts.rolling, true), gte(cohorts.endsOn, today)))
    .orderBy(asc(cohorts.startsOn));
  return {
    intake: course.intake,
    kind: course.kind,
    durationDays: course.durationDays,
    days: groupDays(course.durationDays),
    staff: staff.map((s) => ({ ...s, role: s.role as CourseStaffRole })),
    candidates,
    groups: groups.map((g) => ({
      ...g,
      endsOn: g.endsOn!,
      cap: groupCap(facilitators),
      qualificationTitle: course.title,
    })),
  };
}

/**
 * Save the course's monthly settings: intake, duration (days) and standing
 * staff. Turning monthly on needs a duration (accredited: from the Skills
 * Programme document) and at least one facilitator, since each takes 20
 * learners at most. Groups that haven't started pick up staff changes at once.
 */
export async function saveMonthlySettings(
  ctx: ServerCtx,
  actor: AccessContext | null,
  input: {
    qualificationId: string;
    monthly: boolean;
    durationDays: number | null;
    facilitatorIds: string[];
    assessorId: string | null;
    moderatorIds: string[];
  },
): Promise<void> {
  const admin = await authorize(ctx, actor, ADMIN, "admin.monthlyGroups.save");
  const [course] = await ctx.db
    .select({ id: qualifications.id, kind: qualifications.kind, priceCents: qualifications.priceCents })
    .from(qualifications)
    .where(eq(qualifications.id, input.qualificationId));
  if (!course) throw new OnboardingError("Course not found.");
  const d = input.durationDays;
  if (d !== null && (!Number.isInteger(d) || d < 1 || d > 3650)) {
    throw new OnboardingError("Enter the duration as a whole number of days (1 to 3650).");
  }
  const facilitatorIds = [...new Set(input.facilitatorIds)];
  const moderatorIds = [...new Set(input.moderatorIds)];
  if (input.monthly) {
    if (course.priceCents === null) throw new OnboardingError("Monthly groups are for paid courses: set a price first.");
    if (course.kind === "accredited" && d === null)
      throw new OnboardingError("Enter the duration in days from the Skills Programme document.");
    if (facilitatorIds.length === 0) throw new OnboardingError("Choose at least one facilitator (each takes up to 20 learners a group).");
  }
  const people = [...facilitatorIds, ...moderatorIds, ...(input.assessorId ? [input.assessorId] : [])];
  if (people.length > 0) {
    const found = await ctx.db.select({ id: users.id }).from(users).where(inArray(users.id, people));
    if (found.length !== new Set(people).size) throw new OnboardingError("Choose staff from the list.");
  }

  await ctx.db.transaction(async (tx) => {
    await tx
      .update(qualifications)
      .set({ intake: input.monthly ? "monthly" : "fixed", durationDays: d })
      .where(eq(qualifications.id, input.qualificationId));
    await tx.delete(courseStaff).where(eq(courseStaff.qualificationId, input.qualificationId));
    const rows = [
      ...facilitatorIds.map((userId) => ({ userId, role: "facilitator" as const })),
      ...moderatorIds.map((userId) => ({ userId, role: "moderator" as const })),
      ...(input.assessorId ? [{ userId: input.assessorId, role: "assessor" as const }] : []),
    ];
    if (rows.length > 0) {
      await tx.insert(courseStaff).values(rows.map((r) => ({ ...r, qualificationId: input.qualificationId, grantedBy: admin.userId })));
    }
  });
  await writeAudit(ctx, {
    action: "admin.course.monthly_settings",
    actorId: admin.userId,
    entityType: "qualification",
    entityId: input.qualificationId,
    after: { monthly: input.monthly, durationDays: d, facilitators: facilitatorIds.length, moderators: moderatorIds.length, assessor: input.assessorId !== null },
  });
  if (input.monthly) {
    const [c] = await monthlyCourses(ctx.db, input.qualificationId);
    if (c) await ensureGroups(ctx, c, sastToday(ctx.now()));
  }
}

/** Facilitators on a course's standing staff (sets the group cap). */
export async function courseFacilitatorIds(db: Db, qualificationId: string): Promise<string[]> {
  const rows = await db
    .select({ userId: courseStaff.userId })
    .from(courseStaff)
    .where(and(eq(courseStaff.qualificationId, qualificationId), eq(courseStaff.role, "facilitator")));
  return rows.map((r) => r.userId);
}

/** Learners holding a place in a group (active or completed). */
export async function groupLearnerCount(db: Db, cohortId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(enrolments)
    .where(and(eq(enrolments.cohortId, cohortId), inArray(enrolments.status, ["active", "completed"])));
  return row?.n ?? 0;
}

/** The nightly job (app/api/cron/monthly-groups). Later phases add placement, reminders and nudges. */
export async function runMonthlyGroupsJob(ctx: ServerCtx): Promise<Record<string, unknown>> {
  const groups = await ensureAllGroups(ctx);
  const released = await releaseWaitingSeats(ctx);
  const notices = await sendGroupNotices(ctx);
  return { ...groups, released, notices };
}

// ---------------------------------------------------------------------------
// Placement: buyers and claimers join the next group with room (ADR-025)
// ---------------------------------------------------------------------------

/** How far ahead placement looks for a group with room before giving up (seat waits for staff). */
const MAX_MONTHS_SEARCH = 24;

/** Learners per facilitator in a group (active or completed). */
async function facilitatorLoad(db: Db, cohortId: string): Promise<{ total: number; byFacilitator: Map<string, number> }> {
  const rows = await db
    .select({ facilitatorId: enrolments.facilitatorId, n: sql<number>`count(*)::int` })
    .from(enrolments)
    .where(and(eq(enrolments.cohortId, cohortId), inArray(enrolments.status, ["active", "completed"])))
    .groupBy(enrolments.facilitatorId);
  const byFacilitator = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    total += r.n;
    if (r.facilitatorId) byFacilitator.set(r.facilitatorId, r.n);
  }
  return { total, byFacilitator };
}

/**
 * Enrol the learner in the course's first group on or after `from` that has
 * room (20 per facilitator), with the facilitator who has fewest learners,
 * and place their seat. Run inside a transaction: the group row is locked so
 * two payments can't overfill it. Returns null (the seat stays claimed and
 * shows on Paid seats) when the course has no monthly groups or no facilitator.
 */
export async function placeInNextGroup(
  db: Db,
  input: { userId: string; qualificationId: string; seatId: string | null; from: string; now: Date },
): Promise<{ enrolmentId: string; cohortId: string; startsOn: string } | null> {
  const [course] = await monthlyCourses(db, input.qualificationId);
  if (!course) return null;
  const facilitators = await courseFacilitatorIds(db, input.qualificationId);
  if (facilitators.length === 0) return null;
  let startsOn = nextStartOn(input.from);
  for (let i = 0; i < MAX_MONTHS_SEARCH; i++, startsOn = nextStartAfter(startsOn)) {
    const group = await groupAt(db, course, startsOn);
    const enrolmentId = await tryGroup(db, group.id, facilitators, input.userId);
    if (!enrolmentId) continue;
    if (input.seatId) await placeSeat(db, input.seatId, enrolmentId, input.now);
    return { enrolmentId, cohortId: group.id, startsOn };
  }
  return null;
}

/**
 * Enrol the learner in this group if it has room, with the facilitator who
 * has fewest learners; null when it is full. Locks the group row first.
 */
async function tryGroup(db: Db, cohortId: string, facilitators: string[], userId: string): Promise<string | null> {
  await db.select({ id: cohorts.id }).from(cohorts).where(eq(cohorts.id, cohortId)).for("update");
  const load = await facilitatorLoad(db, cohortId);
  if (load.total >= groupCap(facilitators.length)) return null;
  const facilitatorId = [...facilitators].sort((a, b) => (load.byFacilitator.get(a) ?? 0) - (load.byFacilitator.get(b) ?? 0))[0]!;
  return enrolInGroup(db, userId, cohortId, facilitatorId);
}

async function placeSeat(db: Db, seatId: string, enrolmentId: string, now: Date): Promise<void> {
  // The enrolments trigger usually places it already; this covers the rest.
  await db.update(seats).set({ status: "placed", enrolmentId, placedAt: now }).where(and(eq(seats.id, seatId), eq(seats.status, "claimed")));
}

/** A fresh active enrolment in the group (reusing the row if they were in it before). */
async function enrolInGroup(db: Db, userId: string, cohortId: string, facilitatorId: string): Promise<string> {
  const [existing] = await db
    .select({ id: enrolments.id })
    .from(enrolments)
    .where(and(eq(enrolments.userId, userId), eq(enrolments.cohortId, cohortId)));
  if (existing) {
    await db
      .update(enrolments)
      .set({ status: "active", facilitatorId, endedReason: null, completedAt: null })
      .where(eq(enrolments.id, existing.id));
    return existing.id;
  }
  const [row] = await db.insert(enrolments).values({ userId, cohortId, facilitatorId }).returning({ id: enrolments.id });
  return row!.id;
}

export type HeldSeat = { seatId: string; qualificationId: string; kind: "accredited" | "short_course"; bundleId: string | null };

/**
 * Start the courses a learner now holds (bought for themselves, or claimed).
 * Monthly courses join the next group; within a bundle only the first monthly
 * course does, and each later one waits for the one before it (bundle order).
 * Other short courses enrol on their open cohort at once; other accredited
 * programmes wait for staff, as before (ADR-024). Returns the new enrolments.
 */
export async function startHeldSeats(db: Db, userId: string, held: HeldSeat[], now: Date): Promise<string[]> {
  if (held.length === 0) return [];
  const ids = [...new Set(held.map((h) => h.qualificationId))];
  const monthly = new Set(
    (
      await db
        .select({ id: qualifications.id })
        .from(qualifications)
        .where(and(inArray(qualifications.id, ids), eq(qualifications.intake, "monthly")))
    ).map((r) => r.id),
  );
  const bundleIds = [...new Set(held.flatMap((h) => (h.bundleId && monthly.has(h.qualificationId) ? [h.bundleId] : [])))];
  const order = new Map<string, number>();
  if (bundleIds.length > 0) {
    const rows = await db
      .select({ bundleId: bundleCourses.bundleId, qualificationId: bundleCourses.qualificationId, sortOrder: bundleCourses.sortOrder })
      .from(bundleCourses)
      .where(inArray(bundleCourses.bundleId, bundleIds));
    for (const r of rows) order.set(`${r.bundleId}:${r.qualificationId}`, r.sortOrder);
  }
  const today = sastToday(now);
  const enrolled: string[] = [];
  const chains = new Map<string, HeldSeat[]>();
  for (const h of held) {
    if (monthly.has(h.qualificationId) && h.bundleId) {
      chains.set(h.bundleId, [...(chains.get(h.bundleId) ?? []), h]);
    } else if (monthly.has(h.qualificationId)) {
      const placed = await placeInNextGroup(db, { userId, qualificationId: h.qualificationId, seatId: h.seatId, from: today, now });
      if (placed) enrolled.push(placed.enrolmentId);
    } else if (h.kind === "short_course") {
      const enrolmentId = await enrolOnOpenCohort(db, userId, h.qualificationId, h.seatId, now);
      if (enrolmentId) enrolled.push(enrolmentId);
    }
  }
  for (const [bundleId, chain] of chains) {
    const rank = (h: HeldSeat) => order.get(`${bundleId}:${h.qualificationId}`) ?? Number.MAX_SAFE_INTEGER;
    chain.sort((a, b) => rank(a) - rank(b));
    const [first, ...rest] = chain;
    const placed = await placeInNextGroup(db, { userId, qualificationId: first!.qualificationId, seatId: first!.seatId, from: today, now });
    if (placed) enrolled.push(placed.enrolmentId);
    let previous = first!.seatId;
    for (const h of rest) {
      await db.update(seats).set({ waitsForSeatId: previous }).where(eq(seats.id, h.seatId));
      previous = h.seatId;
    }
  }
  return enrolled;
}

/**
 * Nightly: start bundle courses whose previous course is done. A waiting seat
 * is released when the previous course's enrolment is completed, or its group
 * has closed (or the previous place was withdrawn); it joins the first group
 * after that date (never one that has already started).
 */
export async function releaseWaitingSeats(ctx: Pick<ServerCtx, "db" | "now">): Promise<number> {
  const now = ctx.now();
  const today = sastToday(now);
  const waiting = await ctx.db
    .select({
      seatId: seats.id,
      userId: seats.userId,
      qualificationId: seats.qualificationId,
      prevStatus: sql<string>`prev.status`,
      prevWithdrawnAt: sql<Date | null>`prev.withdrawn_at`,
      enrolmentStatus: sql<string | null>`e.status`,
      completedAt: sql<Date | null>`e.completed_at`,
      endsOn: sql<string | null>`to_char(c.ends_on, 'YYYY-MM-DD')`,
      rolling: sql<boolean | null>`c.rolling`,
    })
    .from(seats)
    .innerJoin(sql`seats prev`, sql`prev.id = ${seats.waitsForSeatId}`)
    .leftJoin(sql`enrolments e`, sql`e.id = prev.enrolment_id`)
    .leftJoin(sql`cohorts c`, sql`c.id = e.cohort_id`)
    .where(and(eq(seats.status, "claimed"), sql`${seats.waitsForSeatId} IS NOT NULL`));
  let released = 0;
  for (const w of waiting) {
    let doneOn: string | null = null;
    if (w.prevStatus === "withdrawn") doneOn = sastToday(new Date(w.prevWithdrawnAt ?? now));
    else if (w.enrolmentStatus === "completed" && w.completedAt) doneOn = sastToday(new Date(w.completedAt));
    else if (w.rolling && w.endsOn && w.endsOn < today) doneOn = w.endsOn;
    if (!doneOn || !w.userId) continue;
    const from = [nextStartAfter(doneOn), nextStartOn(today)].sort().at(-1)!;
    const placed = await ctx.db.transaction(async (tx) => {
      const db = tx as unknown as Db;
      return placeInNextGroup(db, { userId: w.userId!, qualificationId: w.qualificationId, seatId: w.seatId, from, now });
    });
    if (placed) {
      released++;
      await writeAudit({ db: ctx.db, ipHash: null }, { action: "learner.enrolled", entityType: "enrolment", entityId: placed.enrolmentId, after: { seatId: w.seatId, reason: "bundle_next" } });
    }
  }
  return released;
}

/** For the course page and checkout: the next start with room, and whether an earlier one is full. */
export async function nextOpenStart(
  ctx: Pick<ServerCtx, "db" | "now">,
  qualificationId: string,
): Promise<{ startsOn: string; fullStartsOn: string | null } | null> {
  const [course] = await monthlyCourses(ctx.db, qualificationId);
  if (!course) return null;
  const facilitators = await courseFacilitatorIds(ctx.db, qualificationId);
  if (facilitators.length === 0) return null;
  const cap = groupCap(facilitators.length);
  let fullStartsOn: string | null = null;
  let startsOn = nextStartOn(sastToday(ctx.now()));
  for (let i = 0; i < MAX_MONTHS_SEARCH; i++, startsOn = nextStartAfter(startsOn)) {
    const [g] = await ctx.db
      .select({ id: cohorts.id })
      .from(cohorts)
      .where(and(eq(cohorts.qualificationId, qualificationId), eq(cohorts.rolling, true), eq(cohorts.startsOn, startsOn)));
    if (!g || (await groupLearnerCount(ctx.db, g.id)) < cap) return { startsOn, fullStartsOn };
    fullStartsOn ??= startsOn;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Moving, deferring and reassigning (ADR-025)
// ---------------------------------------------------------------------------

export class GroupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GroupError";
  }
}

type EnrolmentInGroup = {
  id: string;
  userId: string;
  status: "active" | "completed" | "withdrawn";
  cohortId: string;
  qualificationId: string;
  title: string;
  rolling: boolean;
  startsOn: string;
  endsOn: string | null;
  facilitatorId: string | null;
};

async function loadEnrolment(db: Db, enrolmentId: string): Promise<EnrolmentInGroup> {
  const [e] = await db
    .select({
      id: enrolments.id,
      userId: enrolments.userId,
      status: enrolments.status,
      cohortId: enrolments.cohortId,
      qualificationId: cohorts.qualificationId,
      title: qualifications.title,
      rolling: cohorts.rolling,
      startsOn: cohorts.startsOn,
      endsOn: cohorts.endsOn,
      facilitatorId: enrolments.facilitatorId,
    })
    .from(enrolments)
    .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
    .innerJoin(qualifications, eq(qualifications.id, cohorts.qualificationId))
    .where(eq(enrolments.id, enrolmentId));
  if (!e) throw new GroupError("Enrolment not found.");
  return e;
}

export type LaterGroup = { cohortId: string; name: string; startsOn: string; endsOn: string; learners: number; cap: number; full: boolean };

/**
 * Groups of the course that start after the learner's current group (the
 * next ones are created if needed). Learners deferring see the next 2; staff
 * see every later group that exists or is due within MONTHS_AHEAD.
 */
async function laterGroupsFor(
  ctx: Pick<ServerCtx, "db" | "now">,
  e: { qualificationId: string; startsOn: string },
  limit: number | null,
): Promise<LaterGroup[]> {
  const [course] = await monthlyCourses(ctx.db, e.qualificationId);
  if (!course) return [];
  const facilitators = await courseFacilitatorIds(ctx.db, e.qualificationId);
  const cap = groupCap(facilitators.length);
  const today = sastToday(ctx.now());
  const from = [nextStartAfter(e.startsOn), nextStartOn(today)].sort().at(-1)!;
  for (const startsOn of startsFrom(from, limit ?? MONTHS_AHEAD)) await groupAt(ctx.db, course, startsOn);
  const rows = await ctx.db
    .select({ cohortId: cohorts.id, name: cohorts.name, startsOn: cohorts.startsOn, endsOn: cohorts.endsOn })
    .from(cohorts)
    .where(and(eq(cohorts.qualificationId, e.qualificationId), eq(cohorts.rolling, true), gte(cohorts.startsOn, from)))
    .orderBy(asc(cohorts.startsOn));
  const out: LaterGroup[] = [];
  for (const r of limit === null ? rows : rows.slice(0, limit)) {
    const learners = await groupLearnerCount(ctx.db, r.cohortId);
    out.push({ ...r, endsOn: r.endsOn!, learners, cap, full: learners >= cap });
  }
  return out;
}

/** Staff: groups after this one, for "Move to a later group" (Admin → People). */
export async function listLaterGroups(ctx: ServerCtx, actor: AccessContext | null, cohortId: string): Promise<LaterGroup[]> {
  await authorize(ctx, actor, ADMIN, "admin.cohort.laterGroups");
  const [c] = await ctx.db
    .select({ qualificationId: cohorts.qualificationId, startsOn: cohorts.startsOn, rolling: cohorts.rolling })
    .from(cohorts)
    .where(eq(cohorts.id, cohortId));
  return c?.rolling ? laterGroupsFor(ctx, c, null) : [];
}

/**
 * Withdraw the enrolment and enrol the learner afresh in a later group of the
 * same course (progress starts again). Their paid place moves with them.
 */
async function moveEnrolment(
  ctx: ServerCtx,
  actorId: string,
  e: EnrolmentInGroup,
  targetCohortId: string,
  reason: "moved" | "deferred",
): Promise<{ enrolmentId: string; startsOn: string; name: string }> {
  if (!e.rolling) throw new GroupError("Only learners in a monthly group can be moved this way.");
  if (e.status === "withdrawn") throw new GroupError("This enrolment has already ended.");
  const [target] = await ctx.db
    .select({ id: cohorts.id, name: cohorts.name, startsOn: cohorts.startsOn, qualificationId: cohorts.qualificationId, rolling: cohorts.rolling })
    .from(cohorts)
    .where(eq(cohorts.id, targetCohortId));
  if (!target || !target.rolling || target.qualificationId !== e.qualificationId || target.startsOn <= e.startsOn) {
    throw new GroupError("Choose a later group of the same course.");
  }
  if (target.startsOn < sastToday(ctx.now())) throw new GroupError("That group has already started.");
  const facilitators = await courseFacilitatorIds(ctx.db, e.qualificationId);
  if (facilitators.length === 0) throw new GroupError("The course has no facilitator, so no group can take learners.");
  const newId = await ctx.db.transaction(async (tx) => {
    const db = tx as unknown as Db;
    const id = await tryGroup(db, target.id, facilitators, e.userId);
    if (!id) throw new GroupError(`${target.name} is full. Choose another group.`);
    await db.update(seats).set({ enrolmentId: id, placedAt: ctx.now() }).where(eq(seats.enrolmentId, e.id));
    await db.update(enrolments).set({ status: "withdrawn", completedAt: null, endedReason: reason }).where(eq(enrolments.id, e.id));
    return id;
  });
  await writeAudit(ctx, {
    action: reason === "deferred" ? "learner.group.deferred" : "learner.group.moved",
    actorId,
    entityType: "enrolment",
    entityId: newId,
    after: { fromEnrolmentId: e.id, toCohortId: target.id },
  });
  await notify(ctx, [e.userId], {
    kind: "course_group",
    title: `${e.title}: you're in the ${target.name} group`,
    link: `/learn/${e.qualificationId}`,
    email: {
      subject: `Your new start date: ${formatGroupDate(target.startsOn)}`,
      lines: [
        `You're now in the ${target.name} group for ${e.title}, starting on ${formatGroupDate(target.startsOn)}.`,
        "You'll start the course from the beginning. The first lesson is open already.",
      ],
      cta: "Open the course",
    },
  });
  return { enrolmentId: newId, startsOn: target.startsOn, name: target.name };
}

/** Staff "Move to group" (Admin → People). Starts fresh in the new group. */
export async function moveToGroup(ctx: ServerCtx, actor: AccessContext | null, enrolmentId: string, cohortId: string) {
  const admin = await authorize(ctx, actor, ADMIN, "admin.enrolment.move");
  const e = await loadEnrolment(ctx.db, enrolmentId);
  return moveEnrolment(ctx, admin.userId, e, cohortId, "moved");
}

const LEARNER: { kind: "user" } = { kind: "user" };

/** The learner's own deferral options: open until 14 days after the start, next 2 groups. */
export async function deferralOptions(
  ctx: ServerCtx,
  actor: AccessContext | null,
  qualificationId: string,
): Promise<{ enrolmentId: string; closesOn: string; groups: LaterGroup[] } | null> {
  const a = await authorize(ctx, actor, LEARNER, "learner.deferral.options");
  const e = await currentRollingEnrolment(ctx.db, a.userId, qualificationId);
  if (!e || e.status !== "active" || sastToday(ctx.now()) > deferralClosesOn(e.startsOn)) return null;
  const groups = await laterGroupsFor(ctx, e, 2);
  return { enrolmentId: e.id, closesOn: deferralClosesOn(e.startsOn), groups };
}

/** "Start in a later month": the learner moves themselves (starts fresh); their facilitator is told. */
export async function deferEnrolment(ctx: ServerCtx, actor: AccessContext | null, qualificationId: string, cohortId: string) {
  const a = await authorize(ctx, actor, LEARNER, "learner.deferral");
  const options = await deferralOptions(ctx, a, qualificationId);
  if (!options) throw new GroupError("You can't change your start date any more. Ask us for help instead.");
  const choice = options.groups.find((g) => g.cohortId === cohortId);
  if (!choice || choice.full) throw new GroupError("Choose one of the groups with space.");
  const e = await loadEnrolment(ctx.db, options.enrolmentId);
  const moved = await moveEnrolment(ctx, a.userId, e, cohortId, "deferred");
  if (e.facilitatorId) {
    await notify(ctx, [e.facilitatorId], {
      kind: "course_group",
      title: `A learner moved to the ${moved.name} group of ${e.title}`,
      link: "/staff/learners",
      email: { subject: "A learner changed their start date", lines: [`One of your learners in ${e.title} moved to the ${moved.name} group.`], cta: "Open My learners" },
    });
  }
  return moved;
}

async function currentRollingEnrolment(db: Db, userId: string, qualificationId: string): Promise<EnrolmentInGroup | null> {
  const [row] = await db
    .select({ id: enrolments.id })
    .from(enrolments)
    .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
    .where(
      and(
        eq(enrolments.userId, userId),
        eq(cohorts.qualificationId, qualificationId),
        eq(cohorts.rolling, true),
        inArray(enrolments.status, ["active", "completed"]),
      ),
    )
    .orderBy(sql`${cohorts.startsOn} desc`)
    .limit(1);
  return row ? loadEnrolment(db, row.id) : null;
}

/** Admin: give a learner in a monthly group another of the group's facilitators (20 each at most). */
export async function reassignFacilitator(ctx: ServerCtx, actor: AccessContext | null, enrolmentId: string, facilitatorId: string) {
  const admin = await authorize(ctx, actor, ADMIN, "admin.enrolment.facilitator");
  const e = await loadEnrolment(ctx.db, enrolmentId);
  if (!e.rolling) throw new GroupError("Only learners in a monthly group have their own facilitator.");
  if (e.facilitatorId === facilitatorId) return;
  const [grant] = await ctx.db
    .select({ id: roleGrants.id })
    .from(roleGrants)
    .where(and(eq(roleGrants.userId, facilitatorId), eq(roleGrants.role, "facilitator"), eq(roleGrants.cohortId, e.cohortId)));
  if (!grant) throw new GroupError("Choose one of this group's facilitators.");
  const load = await facilitatorLoad(ctx.db, e.cohortId);
  if ((load.byFacilitator.get(facilitatorId) ?? 0) >= LEARNERS_PER_FACILITATOR) {
    throw new GroupError(`That facilitator already has ${LEARNERS_PER_FACILITATOR} learners in this group.`);
  }
  await ctx.db.update(enrolments).set({ facilitatorId }).where(eq(enrolments.id, enrolmentId));
  await writeAudit(ctx, { action: "admin.enrolment.facilitator", actorId: admin.userId, entityType: "enrolment", entityId: enrolmentId });
}

/** A group's facilitators (for the Change facilitator dialog). */
export async function groupFacilitators(ctx: Pick<ServerCtx, "db">, cohortId: string): Promise<{ userId: string; name: string; learners: number }[]> {
  const rows = await ctx.db
    .select({ userId: users.id, name: users.displayName })
    .from(roleGrants)
    .innerJoin(users, eq(users.id, roleGrants.userId))
    .where(and(eq(roleGrants.cohortId, cohortId), eq(roleGrants.role, "facilitator")))
    .orderBy(asc(users.displayName));
  const load = await facilitatorLoad(ctx.db, cohortId);
  return rows.map((r) => ({ ...r, learners: load.byFacilitator.get(r.userId) ?? 0 }));
}

// ---------------------------------------------------------------------------
// Start reminders and nudges (nightly, once each per enrolment)
// ---------------------------------------------------------------------------

type NoticeKind = "starts_soon" | "started" | "halfway" | "week_left";

/** Which once-only message is due today for a learner's group, if any. */
export function dueNotice(today: string, g: { startsOn: string; endsOn: string }, progressPercent: number, completed: boolean): NoticeKind[] {
  const due: NoticeKind[] = [];
  if (completed) return due;
  if (today >= addDays(g.startsOn, -2) && today < g.startsOn) due.push("starts_soon");
  if (today >= g.startsOn && today <= addDays(g.startsOn, 2)) due.push("started");
  const days = Math.round((Date.parse(`${g.endsOn}T00:00:00Z`) - Date.parse(`${g.startsOn}T00:00:00Z`)) / 86_400_000) + 1;
  const halfway = addDays(g.startsOn, Math.floor(days / 2));
  if (today >= halfway && today < addDays(g.endsOn, -7) && progressPercent < 50) due.push("halfway");
  if (today >= addDays(g.endsOn, -7) && today <= g.endsOn) due.push("week_left");
  return due;
}

export async function sendGroupNotices(ctx: ServerCtx): Promise<number> {
  const today = sastToday(ctx.now());
  const rows = await ctx.db
    .select({
      enrolmentId: enrolments.id,
      userId: enrolments.userId,
      status: enrolments.status,
      qualificationId: cohorts.qualificationId,
      title: qualifications.title,
      groupName: cohorts.name,
      startsOn: cohorts.startsOn,
      endsOn: cohorts.endsOn,
      total: sql<number>`(select count(*)::int from sections s join modules m on m.id = s.module_id where m.qualification_id = ${cohorts.qualificationId})`,
      done: sql<number>`(select count(*)::int from section_progress sp where sp.enrolment_id = ${enrolments.id} and sp.completed_at is not null)`,
    })
    .from(enrolments)
    .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
    .innerJoin(qualifications, eq(qualifications.id, cohorts.qualificationId))
    .where(
      and(
        eq(cohorts.rolling, true),
        inArray(enrolments.status, ["active", "completed"]),
        gte(cohorts.endsOn, today),
        sql`${cohorts.startsOn} <= ${addDays(today, 2)}`,
      ),
    );
  let sent = 0;
  for (const r of rows) {
    const pct = r.total > 0 ? Math.round((r.done / r.total) * 100) : 0;
    for (const kind of dueNotice(today, { startsOn: r.startsOn, endsOn: r.endsOn! }, pct, r.status === "completed")) {
      const [claimed] = await ctx.db
        .insert(groupNotices)
        .values({ enrolmentId: r.enrolmentId, kind })
        .onConflictDoNothing()
        .returning({ id: groupNotices.id });
      if (!claimed) continue;
      await notify(ctx, [r.userId], noticeMessage(kind, { ...r, endsOn: r.endsOn!, pct }));
      sent++;
    }
  }
  return sent;
}

function noticeMessage(
  kind: NoticeKind,
  r: { title: string; groupName: string; qualificationId: string; startsOn: string; endsOn: string; pct: number },
): Parameters<typeof notify>[2] {
  const link = `/learn/${r.qualificationId}`;
  const start = formatGroupDate(r.startsOn);
  const end = formatGroupDate(r.endsOn);
  switch (kind) {
    case "starts_soon":
      return {
        kind: "course_group",
        title: `${r.title} starts on ${start}`,
        link,
        email: {
          subject: `Your course starts on ${start}`,
          lines: [`${r.title} starts on ${start} with the ${r.groupName} group.`, "The first lesson is open already if you'd like a head start."],
          cta: "Open the course",
        },
      };
    case "started":
      return {
        kind: "course_group",
        title: `${r.title} has started`,
        link,
        email: {
          subject: "Your course has started",
          lines: [`${r.title} has started: every lesson is open now.`, `Your group runs until ${end}.`],
          cta: "Start learning",
        },
      };
    case "halfway":
      return {
        kind: "course_group",
        title: `${r.title}: halfway point`,
        link,
        email: {
          subject: "You're halfway through your group",
          lines: [
            `Your group for ${r.title} is halfway through, and you've finished ${r.pct}% of the lessons.`,
            `It closes on ${end}. A little each day will get you there.`,
          ],
          cta: "Continue learning",
        },
      };
    case "week_left":
      return {
        kind: "course_group",
        title: `${r.title}: 7 days left`,
        link,
        email: {
          subject: "7 days left in your course",
          lines: [`Your group for ${r.title} closes on ${end}.`, "Finish your lessons and final assessment before then: after that the course closes."],
          cta: "Continue learning",
        },
      };
  }
}
