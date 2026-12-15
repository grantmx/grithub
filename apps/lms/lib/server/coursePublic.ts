import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  assessmentBlueprints,
  blueprintRules,
  cohorts,
  courseInterests,
  enrolments,
  modules,
  practicalBriefs,
  qualifications,
  sections,
} from "db";
import { decide, type AccessContext } from "@/lib/access";
import { canBuy, coverVersion } from "@/lib/courseOffer";
import { PUBLISHER, type CourseCover, type CourseKind } from "./catalogue";
import type { ServerCtx } from "./context";
import { hasWaitingSeat, purchasesOn } from "./orders";
import { bundlesWithCourse } from "./bundles";

/**
 * The public course page (L30) and its syllabus (ADR-023; design.md §14,
 * 2026-12-06). Published courses for everyone, signed in or not; draft or
 * unpublished courses only for publishers, as a preview. Only what a course
 * advertises is read: titles, minutes, outcomes, the final exam's rules.
 * Never lesson text, questions, answers or anything about learners other
 * than the viewer's own enrolment and interest.
 */

export type PublicLesson = { title: string; minutes: number | null; outcomes: string[] };
/**
 * practicalTasks: a Practical module's tasks (practical briefs), shown as a
 * count in place of lessons (design.md §14, 2026-12-15). Published ones only;
 * drafts too while a publisher previews an unlisted course.
 */
export type PublicModule = {
  number: number;
  title: string;
  kind: "knowledge" | "practical";
  minutes: number;
  lessons: PublicLesson[];
  practicalTasks: number;
};

export type PublicCourse = {
  id: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
  overview: string | null;
  kind: CourseKind;
  nqfLevel: number | null;
  priceCents: number | null;
  priceNote: string | null;
  cover: CourseCover | null;
  modules: PublicModule[];
  totalMinutes: number;
  /** Short courses: the final exam's rules. */
  finalExam: { questions: number; passMarkPercent: number; maxAttempts: number; timeLimitMinutes: number | null } | null;
  /** False when a publisher is previewing a course learners can't see. */
  listed: boolean;
  /** Changes whenever anything shown changes (syllabus cache key). */
  version: string;
  /** Buy shows (ADR-024): purchases are on, the course is published and has a price. */
  buyable: boolean;
  /** Bundles on sale that include this course ("Also in", design.md §14, 2026-12-13). */
  alsoIn: { id: string; title: string; courses: number; totalCents: number }[];
  /** paidSeat: paid, waiting for staff to complete the registration. */
  viewer: { signedIn: boolean; enrolled: boolean; interested: boolean; paidSeat: boolean };
};

export async function getPublicCourse(
  ctx: Pick<ServerCtx, "db">,
  qualificationId: string,
  actor: AccessContext | null,
): Promise<PublicCourse | null> {
  const [q] = await ctx.db
    .select({
      id: qualifications.id,
      title: qualifications.title,
      subtitle: qualifications.subtitle,
      summary: qualifications.summary,
      overview: qualifications.overview,
      kind: qualifications.kind,
      nqfLevel: qualifications.nqfLevel,
      priceCents: qualifications.priceCents,
      priceNote: qualifications.priceNote,
      coverKey: qualifications.coverBlobKey,
      coverAlt: qualifications.coverAlt,
      status: qualifications.status,
      archivedAt: qualifications.archivedAt,
      updatedAt: qualifications.updatedAt,
    })
    .from(qualifications)
    .where(eq(qualifications.id, qualificationId));
  if (!q) return null;
  const listed = q.status === "active" && q.archivedAt === null;
  if (!listed && !(actor && decide(PUBLISHER, actor).result === "allow")) return null;

  const mods = await ctx.db
    .select({ id: modules.id, title: modules.title, kind: modules.type, updatedAt: modules.updatedAt })
    .from(modules)
    .where(eq(modules.qualificationId, q.id))
    .orderBy(asc(modules.sortOrder), asc(modules.code));
  const moduleIds = mods.map((m) => m.id);
  const secs = moduleIds.length
    ? await ctx.db
        .select({
          moduleId: sections.moduleId,
          title: sections.title,
          minutes: sections.estimatedMinutes,
          outcomes: sections.outcomes,
          updatedAt: sections.updatedAt,
        })
        .from(sections)
        .where(inArray(sections.moduleId, moduleIds))
        .orderBy(asc(sections.sortOrder), asc(sections.title))
    : [];

  const practicalIds = mods.filter((m) => m.kind === "practical").map((m) => m.id);
  const briefs = practicalIds.length
    ? await ctx.db
        .select({ moduleId: practicalBriefs.moduleId, updatedAt: practicalBriefs.updatedAt })
        .from(practicalBriefs)
        .where(and(inArray(practicalBriefs.moduleId, practicalIds), listed ? eq(practicalBriefs.status, "published") : undefined))
    : [];

  let finalExam: PublicCourse["finalExam"] = null;
  if (q.kind === "short_course" && moduleIds.length) {
    const [bp] = await ctx.db
      .select({
        id: assessmentBlueprints.id,
        passMarkPercent: assessmentBlueprints.passMarkPercent,
        maxAttempts: assessmentBlueprints.maxAttempts,
        timeLimitMinutes: assessmentBlueprints.timeLimitMinutes,
      })
      .from(assessmentBlueprints)
      .where(and(inArray(assessmentBlueprints.moduleId, moduleIds), sql`${assessmentBlueprints.kind}::text = 'final'`))
      .limit(1);
    if (bp) {
      const [paper] = await ctx.db
        .select({ questions: sql<number>`coalesce(sum(${blueprintRules.questionCount}), 0)::int` })
        .from(blueprintRules)
        .where(eq(blueprintRules.blueprintId, bp.id));
      finalExam = { questions: paper?.questions ?? 0, passMarkPercent: bp.passMarkPercent, maxAttempts: bp.maxAttempts, timeLimitMinutes: bp.timeLimitMinutes };
    }
  }

  const builtModules: PublicModule[] = mods.map((m, i) => {
    const lessons = secs
      .filter((s) => s.moduleId === m.id)
      .map((s) => ({ title: s.title, minutes: s.minutes, outcomes: s.outcomes.filter((o) => o.trim()) }));
    return {
      number: i + 1,
      title: m.title,
      kind: m.kind,
      minutes: lessons.reduce((t, l) => t + (l.minutes ?? 0), 0),
      lessons,
      practicalTasks: briefs.filter((b) => b.moduleId === m.id).length,
    };
  });

  const stamps = [q.updatedAt, ...mods.map((m) => m.updatedAt), ...secs.map((s) => s.updatedAt), ...briefs.map((b) => b.updatedAt)];
  const version = `${Math.max(...stamps.map((d) => d.getTime()))}-${secs.length}-${briefs.length}`;

  return {
    id: q.id,
    title: q.title,
    subtitle: q.subtitle,
    summary: q.summary,
    overview: q.overview,
    kind: q.kind,
    nqfLevel: q.nqfLevel,
    priceCents: q.priceCents,
    priceNote: q.priceNote,
    cover: q.coverKey && q.coverAlt ? { alt: q.coverAlt, version: coverVersion(q.coverKey) } : null,
    modules: builtModules,
    totalMinutes: builtModules.reduce((t, m) => t + m.minutes, 0),
    finalExam,
    listed,
    version,
    buyable: listed && canBuy(q) && purchasesOn(),
    alsoIn: listed ? await bundlesWithCourse(ctx, q.id) : [],
    viewer: actor ? await viewerState(ctx, q.id, actor.userId) : { signedIn: false, enrolled: false, interested: false, paidSeat: false },
  };
}

async function viewerState(ctx: Pick<ServerCtx, "db">, qualificationId: string, userId: string) {
  const [enrolled] = await ctx.db
    .select({ id: enrolments.id })
    .from(enrolments)
    .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
    .where(and(eq(enrolments.userId, userId), eq(enrolments.status, "active"), eq(cohorts.qualificationId, qualificationId)))
    .limit(1);
  const [interest] = await ctx.db
    .select({ id: courseInterests.id })
    .from(courseInterests)
    .where(and(eq(courseInterests.userId, userId), eq(courseInterests.qualificationId, qualificationId), sql`${courseInterests.withdrawnAt} is null`))
    .limit(1);
  const paidSeat = enrolled ? false : await hasWaitingSeat(ctx.db, userId, qualificationId);
  return { signedIn: true, enrolled: Boolean(enrolled), interested: Boolean(interest), paidSeat };
}
