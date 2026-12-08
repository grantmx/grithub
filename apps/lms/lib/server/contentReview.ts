import { and, asc, desc, eq, inArray, lt, ne, sql } from "drizzle-orm";
import {
  answerOptions,
  briefCriteria,
  briefVariants,
  contentApprovals,
  contentItems,
  modules,
  practicalBriefs,
  qualifications,
  questionBanks,
  questionVersions,
  questions,
  reviewFlags,
  rubricCriteria,
  sectionPoolQuestions,
  sectionQuestionPools,
  sections,
  users,
} from "db";
import type { AccessContext, Requirement } from "@/lib/access";
import { validateMarkdown } from "@/lib/markdownParse";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import { isUuid } from "./input";
import type { ApprovalOutcome, ApprovalStage, ApprovalTargetType, ReviewFlagView } from "./contentApproval";
import type { ServerCtx } from "./context";

/**
 * Content review screens (/staff/content-review, design.md §14, 2026-12-03).
 * Reads what waits for the assessor and moderator stages of the approval
 * workflow (contentApproval.ts, ADR-019), grouped by lesson, then curriculum
 * topic, then practical brief; and the lesson-text editor.
 *
 * Answer keys, rubrics and marking guides are returned here: every function is
 * for assessors, moderators and SDP admins only (never learners or facilitators).
 */

type Ctx = ServerCtx;

const REVIEWERS: Requirement = { kind: "roles", anyOf: ["assessor", "moderator", "sdp_admin", "super_admin"], stepUp: true };
/** Lesson text is edited by assessors (design.md §14, 2026-12-03). */
const TEXT_EDITOR: Requirement = { kind: "roles", anyOf: ["assessor", "super_admin"], stepUp: true };

export class ReviewError extends Error {
  constructor(
    public readonly code: "not_found" | "invalid" | "stale",
    message: string,
  ) {
    super(message);
    this.name = "ReviewError";
  }
}

export type SignOff = {
  outcome: ApprovalOutcome;
  reviewerId: string | null;
  reviewerName: string | null;
  at: Date;
  note: string | null;
  legacy: boolean;
};

/** Review state of the newest version of one item. */
export type ReviewStatus = {
  /** null once a moderator approved it. */
  waitingFor: ApprovalStage | null;
  assessor: SignOff | null;
  moderator: SignOff | null;
  /** The latest review at the waiting stage asked for changes. */
  sentBack: boolean;
};

export type Counts = { total: number; waitingAssessor: number; waitingModerator: number; sentBack: number; approved: number };

export type GroupKind = "section" | "topic" | "brief";

export type ReviewGroup = {
  kind: GroupKind;
  href: string;
  ref: string;
  title: string;
  counts: Counts;
};

export type ModuleReview = {
  id: string;
  /** The course the module belongs to; short courses are reviewed as a whole (ADR-022). */
  course: { id: string; title: string; kind: "accredited" | "short_course" };
  code: string;
  ref: string | null;
  title: string;
  counts: Counts;
  flags: ReviewFlagView[];
  groups: ReviewGroup[];
};

/**
 * A module is fully approved when it has content, every item is approved and
 * no module-wide note is still open. The Content review page collapses these
 * to one line (design.md §14, 2026-12-08).
 */
export function moduleFullyApproved(m: Pick<ModuleReview, "counts" | "flags">): boolean {
  return m.counts.total > 0 && m.counts.approved === m.counts.total && !m.flags.some((f) => f.status === "open");
}

const zero = (): Counts => ({ total: 0, waitingAssessor: 0, waitingModerator: 0, sentBack: 0, approved: 0 });

function addTo(c: Counts, s: ReviewStatus) {
  c.total += 1;
  if (s.waitingFor === null) c.approved += 1;
  else if (s.waitingFor === "assessor") c.waitingAssessor += 1;
  else c.waitingModerator += 1;
  if (s.sentBack) c.sentBack += 1;
}

/**
 * The lesson whose section check draws this question, if any. Assessment-bank
 * questions can name a lesson too, so pool membership (not questions.section_id)
 * decides whether a question is reviewed with its lesson.
 */
const checkSectionOf = sql<string | null>`(
  SELECT p.section_id FROM section_pool_questions spq
    JOIN section_question_pools p ON p.id = spq.pool_id
   WHERE spq.question_id = ${questions.id}
   ORDER BY p.section_id LIMIT 1)`;

/** "KM-02-KT01-KT0101" → "KM-02-KT01": bank questions are grouped by curriculum topic. */
export function topicOf(componentRef: string): string {
  return componentRef.match(/^(.*?-KT\d+)(?:-|$)/)?.[1] ?? componentRef;
}

const key = (type: ApprovalTargetType, id: string, version: number) => `${type}:${id}:${version}`;

/** Latest sign-offs for many target versions in one query. */
async function statusesFor(ctx: Ctx, targets: { type: ApprovalTargetType; id: string; version: number }[]): Promise<Map<string, ReviewStatus>> {
  const out = new Map<string, ReviewStatus>();
  if (targets.length === 0) return out;
  const rows: {
    type: ApprovalTargetType;
    id: string;
    version: number;
    stage: ApprovalStage;
    outcome: ApprovalOutcome;
    reviewerId: string | null;
    reviewerName: string | null;
    at: Date;
    note: string | null;
    legacy: boolean;
  }[] = [];
  const ids = [...new Set(targets.map((t) => t.id))];
  for (let i = 0; i < ids.length; i += 500) {
    rows.push(
      ...(await ctx.db
        .select({
          type: contentApprovals.targetType,
          id: contentApprovals.targetId,
          version: contentApprovals.targetVersion,
          stage: contentApprovals.stage,
          outcome: contentApprovals.outcome,
          reviewerId: contentApprovals.reviewerId,
          reviewerName: users.displayName,
          at: contentApprovals.createdAt,
          note: contentApprovals.note,
          legacy: contentApprovals.legacy,
        })
        .from(contentApprovals)
        .leftJoin(users, eq(users.id, contentApprovals.reviewerId))
        .where(inArray(contentApprovals.targetId, ids.slice(i, i + 500)))
        .orderBy(asc(contentApprovals.createdAt))),
    );
  }
  const byKey = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = key(r.type, r.id, r.version);
    byKey.set(k, [...(byKey.get(k) ?? []), r]);
  }
  for (const t of targets) {
    const mine = byKey.get(key(t.type, t.id, t.version)) ?? [];
    const pick = (stage: ApprovalStage): SignOff | null => {
      const list = mine.filter((r) => r.stage === stage);
      const r = list.find((x) => x.outcome === "approved") ?? list[list.length - 1];
      return r ? { outcome: r.outcome, reviewerId: r.reviewerId, reviewerName: r.reviewerName, at: r.at, note: r.note, legacy: r.legacy } : null;
    };
    const assessor = pick("assessor");
    const moderator = pick("moderator");
    const waitingFor: ApprovalStage | null =
      moderator?.outcome === "approved" ? null : assessor?.outcome === "approved" ? "moderator" : "assessor";
    // A moderator sending it back means the assessor has to act (edit, or approve anew).
    const sentBack =
      waitingFor === "assessor"
        ? assessor?.outcome === "changes_requested"
        : waitingFor === "moderator" && moderator?.outcome === "changes_requested";
    out.set(key(t.type, t.id, t.version), { waitingFor, assessor, moderator, sentBack });
  }
  return out;
}

/** Newest version of every content item slot (section, kind, position). */
async function newestItems(ctx: Ctx, sectionIds?: string[]) {
  if (sectionIds && sectionIds.length === 0) return [];
  const rows = await ctx.db
    .select({
      id: contentItems.id,
      sectionId: contentItems.sectionId,
      kind: contentItems.kind,
      sortOrder: contentItems.sortOrder,
      version: contentItems.version,
      status: contentItems.status,
      title: contentItems.title,
    })
    .from(contentItems)
    .where(sectionIds ? inArray(contentItems.sectionId, sectionIds) : sql`true`)
    .orderBy(asc(contentItems.sortOrder), desc(contentItems.version));
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = `${r.sectionId}:${r.kind}:${r.sortOrder}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Newest version of each (non-retired) question. */
async function newestQuestionVersions(ctx: Ctx, questionIds: string[]) {
  const out = new Map<string, { id: string; versionNo: number }>();
  for (let i = 0; i < questionIds.length; i += 500) {
    const rows = await ctx.db
      .select({ id: questionVersions.id, questionId: questionVersions.questionId, versionNo: questionVersions.versionNo })
      .from(questionVersions)
      .where(inArray(questionVersions.questionId, questionIds.slice(i, i + 500)))
      .orderBy(desc(questionVersions.versionNo));
    for (const r of rows) if (!out.has(r.questionId)) out.set(r.questionId, { id: r.id, versionNo: r.versionNo });
  }
  return out;
}

async function openFlagsFor(ctx: Ctx, type: "module", ids: string[]): Promise<Map<string, ReviewFlagView[]>> {
  const out = new Map<string, ReviewFlagView[]>();
  if (ids.length === 0) return out;
  const rows = await ctx.db
    .select({
      id: reviewFlags.id,
      targetId: reviewFlags.targetId,
      source: reviewFlags.source,
      sourceRef: reviewFlags.sourceRef,
      note: reviewFlags.note,
      status: reviewFlags.status,
    })
    .from(reviewFlags)
    .where(and(eq(reviewFlags.targetType, type), inArray(reviewFlags.targetId, ids)))
    .orderBy(asc(reviewFlags.createdAt));
  for (const { targetId, ...f } of rows) out.set(targetId, [...(out.get(targetId) ?? []), f]);
  return out;
}

/**
 * Overview: per module, progress per stage, the module-wide reviewer notes,
 * and every lesson, topic and brief with its counts.
 */
export async function reviewOverview(ctx: Ctx, actor: AccessContext | null): Promise<ModuleReview[]> {
  await authorize(ctx, actor, REVIEWERS, "content.review.overview");
  const mods = await ctx.db
    .select({
      id: modules.id,
      code: modules.code,
      ref: modules.externalRef,
      title: modules.title,
      sortOrder: modules.sortOrder,
      courseId: qualifications.id,
      courseTitle: qualifications.title,
      courseKind: qualifications.kind,
    })
    .from(modules)
    .innerJoin(qualifications, eq(qualifications.id, modules.qualificationId))
    .orderBy(asc(modules.sortOrder), asc(modules.code));
  const secs = await ctx.db
    .select({ id: sections.id, moduleId: sections.moduleId, title: sections.title, ref: sections.externalRef, sortOrder: sections.sortOrder })
    .from(sections)
    .orderBy(asc(sections.sortOrder), asc(sections.externalRef));
  const items = await newestItems(ctx);
  const qs = await ctx.db
    .select({ id: questions.id, sectionId: checkSectionOf, moduleId: questionBanks.moduleId, componentRef: questionBanks.curriculumComponentRef })
    .from(questions)
    .innerJoin(questionBanks, eq(questionBanks.id, questions.bankId))
    .where(ne(questions.status, "retired"));
  const qv = await newestQuestionVersions(ctx, qs.map((q) => q.id));
  const briefs = await ctx.db
    .select({ id: practicalBriefs.id, moduleId: practicalBriefs.moduleId, title: practicalBriefs.title, ref: practicalBriefs.externalRef })
    .from(practicalBriefs)
    .orderBy(asc(practicalBriefs.externalRef), asc(practicalBriefs.createdAt));

  const targets: { type: ApprovalTargetType; id: string; version: number }[] = [
    ...items.map((i) => ({ type: "content_item" as const, id: i.id, version: i.version })),
    ...[...qv.values()].map((v) => ({ type: "question_version" as const, id: v.id, version: v.versionNo })),
    ...briefs.map((b) => ({ type: "practical_brief" as const, id: b.id, version: 1 })),
  ];
  const status = await statusesFor(ctx, targets);
  const flags = await openFlagsFor(ctx, "module", mods.map((m) => m.id));

  const secById = new Map(secs.map((s) => [s.id, s]));
  const groups = new Map<string, ReviewGroup & { moduleId: string; order: number }>();
  const group = (moduleId: string, kind: GroupKind, id: string, ref: string, title: string, order: number) => {
    const k = `${kind}:${id}`;
    let g = groups.get(k);
    if (!g) {
      const href =
        kind === "topic"
          ? `/staff/content-review/topic/${moduleId}/${encodeURIComponent(ref)}`
          : `/staff/content-review/${kind}/${id}`;
      g = { moduleId, kind, href, ref, title, counts: zero(), order };
      groups.set(k, g);
    }
    return g;
  };
  for (const s of secs) group(s.moduleId, "section", s.id, s.ref ?? "", s.title, s.sortOrder);
  for (const i of items) {
    const s = secById.get(i.sectionId);
    if (!s) continue;
    addTo(group(s.moduleId, "section", s.id, s.ref ?? "", s.title, s.sortOrder).counts, status.get(key("content_item", i.id, i.version))!);
  }
  for (const q of qs) {
    const v = qv.get(q.id);
    if (!v) continue;
    const st = status.get(key("question_version", v.id, v.versionNo))!;
    const s = q.sectionId ? secById.get(q.sectionId) : undefined;
    if (s) addTo(group(s.moduleId, "section", s.id, s.ref ?? "", s.title, s.sortOrder).counts, st);
    else {
      const topic = topicOf(q.componentRef);
      addTo(group(q.moduleId, "topic", `${q.moduleId}:${topic}`, topic, `Assessment questions: ${topic}`, 0).counts, st);
    }
  }
  for (const b of briefs) addTo(group(b.moduleId, "brief", b.id, b.ref ?? "", b.title, 0).counts, status.get(key("practical_brief", b.id, 1))!);

  const kindOrder: Record<GroupKind, number> = { section: 0, topic: 1, brief: 2 };
  return mods
    .map((m) => {
      const mine = [...groups.values()]
        .filter((g) => g.moduleId === m.id && g.counts.total > 0)
        .sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || a.order - b.order || a.ref.localeCompare(b.ref, "en", { numeric: true }));
      const counts = zero();
      for (const g of mine) for (const k of Object.keys(counts) as (keyof Counts)[]) counts[k] += g.counts[k];
      return {
        id: m.id,
        course: { id: m.courseId, title: m.courseTitle, kind: m.courseKind },
        code: m.code,
        ref: m.ref,
        title: m.title,
        counts,
        flags: flags.get(m.id) ?? [],
        groups: mine.map(({ kind, href, ref, title, counts: c }) => ({ kind, href, ref, title, counts: c })),
      };
    })
    .filter((m) => m.counts.total > 0 || m.flags.length > 0);
}

// ---------------------------------------------------------------------------
// One review page: a lesson, a curriculum topic, or a practical brief
// ---------------------------------------------------------------------------

export type QuestionContent = {
  stem: string;
  type: string;
  options: { label: string; correct: boolean; pinned: number | null }[];
  explanation: string | null;
  criteria: { label: string; guidance: string | null; maxMarks: number }[];
};

export type ReviewItemContent =
  | { kind: "text"; title: string; body: string; previous: { version: number; title: string; body: string } | null }
  | { kind: "media"; itemKind: string; title: string }
  | ({
      kind: "question";
      questionId: string;
      ref: string | null;
      componentRef: string;
      difficulty: string | null;
      cognitiveLevel: string | null;
      served: boolean;
      previous: ({ version: number } & QuestionContent) | null;
    } & QuestionContent)
  | {
      kind: "brief";
      title: string;
      instructions: string;
      mode: string;
      published: boolean;
      criteria: { code: string; label: string; guidance: string | null }[];
      variants: { label: string; instructions: string }[];
      markingGuide: string | null;
    };

export type ReviewItem = {
  type: ApprovalTargetType;
  id: string;
  version: number;
  editedInLms: boolean;
  status: ReviewStatus;
  flags: ReviewFlagView[];
  content: ReviewItemContent;
};

export type ReviewPage = {
  kind: GroupKind;
  title: string;
  ref: string;
  module: { id: string; code: string; title: string };
  outcomes: string[];
  items: ReviewItem[];
};

async function flagsOn(ctx: Ctx, type: "section" | "question" | "practical_brief", ids: string[]) {
  const out = new Map<string, ReviewFlagView[]>();
  if (ids.length === 0) return out;
  const rows = await ctx.db
    .select({ id: reviewFlags.id, targetId: reviewFlags.targetId, source: reviewFlags.source, sourceRef: reviewFlags.sourceRef, note: reviewFlags.note, status: reviewFlags.status })
    .from(reviewFlags)
    .where(and(eq(reviewFlags.targetType, type), inArray(reviewFlags.targetId, ids)))
    .orderBy(asc(reviewFlags.createdAt));
  for (const { targetId, ...f } of rows) out.set(targetId, [...(out.get(targetId) ?? []), f]);
  return out;
}

async function questionContent(ctx: Ctx, versionId: string): Promise<QuestionContent & { difficulty: string | null; cognitiveLevel: string | null; editedInLms: boolean; firstServedAt: Date | null }> {
  const [v] = await ctx.db.select().from(questionVersions).where(eq(questionVersions.id, versionId));
  const options = await ctx.db
    .select({ label: answerOptions.label, correct: answerOptions.isCorrect, pinned: answerOptions.pinnedPosition })
    .from(answerOptions)
    .where(eq(answerOptions.questionVersionId, versionId))
    .orderBy(asc(answerOptions.authorOrder));
  const criteria = await ctx.db
    .select({ label: rubricCriteria.label, guidance: rubricCriteria.guidance, maxMarks: rubricCriteria.maxMarks })
    .from(rubricCriteria)
    .where(eq(rubricCriteria.questionVersionId, versionId))
    .orderBy(asc(rubricCriteria.sortOrder));
  return {
    stem: v!.stem,
    type: v!.type,
    options,
    explanation: v!.feedback,
    criteria,
    difficulty: v!.difficulty,
    cognitiveLevel: v!.cognitiveLevel,
    editedInLms: v!.editedInLms,
    firstServedAt: v!.firstServedAt,
  };
}

async function questionItems(
  ctx: Ctx,
  qs: { id: string; ref: string | null; componentRef: string; currentVersionId: string | null }[],
): Promise<ReviewItem[]> {
  const newest = await newestQuestionVersions(ctx, qs.map((q) => q.id));
  const status = await statusesFor(
    ctx,
    [...newest.values()].map((v) => ({ type: "question_version" as const, id: v.id, version: v.versionNo })),
  );
  const flags = await flagsOn(ctx, "question", qs.map((q) => q.id));
  const out: ReviewItem[] = [];
  for (const q of qs) {
    const v = newest.get(q.id);
    if (!v) continue;
    const c = await questionContent(ctx, v.id);
    const [prev] = await ctx.db
      .select({ id: questionVersions.id, versionNo: questionVersions.versionNo })
      .from(questionVersions)
      .where(and(eq(questionVersions.questionId, q.id), lt(questionVersions.versionNo, v.versionNo)))
      .orderBy(desc(questionVersions.versionNo))
      .limit(1);
    let previous: ({ version: number } & QuestionContent) | null = null;
    if (prev) {
      const p = await questionContent(ctx, prev.id);
      previous = { version: prev.versionNo, stem: p.stem, type: p.type, options: p.options, explanation: p.explanation, criteria: p.criteria };
    }
    out.push({
      type: "question_version",
      id: v.id,
      version: v.versionNo,
      editedInLms: c.editedInLms,
      status: status.get(key("question_version", v.id, v.versionNo))!,
      flags: flags.get(q.id) ?? [],
      content: {
        kind: "question",
        questionId: q.id,
        ref: q.ref,
        componentRef: q.componentRef,
        difficulty: c.difficulty,
        cognitiveLevel: c.cognitiveLevel,
        served: Boolean(c.firstServedAt),
        stem: c.stem,
        type: c.type,
        options: c.options,
        explanation: c.explanation,
        criteria: c.criteria,
        previous,
      },
    });
  }
  return out;
}

async function moduleOf(ctx: Ctx, moduleId: string) {
  const [m] = await ctx.db.select({ id: modules.id, code: modules.code, title: modules.title }).from(modules).where(eq(modules.id, moduleId));
  if (!m) throw new ReviewError("not_found", "Module not found.");
  return m;
}

/** A lesson: its text (and any other content items) and its section-check questions. */
export async function reviewSection(ctx: Ctx, actor: AccessContext | null, sectionId: string): Promise<ReviewPage> {
  await authorize(ctx, actor, REVIEWERS, "content.review.view");
  if (!isUuid(sectionId)) throw new ReviewError("not_found", "Lesson not found.");
  const [s] = await ctx.db.select().from(sections).where(eq(sections.id, sectionId));
  if (!s) throw new ReviewError("not_found", "Lesson not found.");
  const slots = await newestItems(ctx, [sectionId]);
  const status = await statusesFor(ctx, slots.map((i) => ({ type: "content_item" as const, id: i.id, version: i.version })));
  const sectionFlags = (await flagsOn(ctx, "section", [sectionId])).get(sectionId) ?? [];
  const items: ReviewItem[] = [];
  for (const slot of slots) {
    const [row] = await ctx.db.select().from(contentItems).where(eq(contentItems.id, slot.id));
    const st = status.get(key("content_item", slot.id, slot.version))!;
    if (row!.kind !== "text") {
      items.push({ type: "content_item", id: row!.id, version: row!.version, editedInLms: row!.editedInLms, status: st, flags: [], content: { kind: "media", itemKind: row!.kind, title: row!.title } });
      continue;
    }
    const [prev] = await ctx.db
      .select({ version: contentItems.version, title: contentItems.title, body: contentItems.body })
      .from(contentItems)
      .where(and(eq(contentItems.sectionId, sectionId), eq(contentItems.kind, row!.kind), eq(contentItems.sortOrder, row!.sortOrder), lt(contentItems.version, row!.version)))
      .orderBy(desc(contentItems.version))
      .limit(1);
    items.push({
      type: "content_item",
      id: row!.id,
      version: row!.version,
      editedInLms: row!.editedInLms,
      status: st,
      // Section-level notes travel with the lesson text: ticking them off gates its approval.
      flags: sectionFlags,
      content: { kind: "text", title: row!.title, body: row!.body ?? "", previous: prev ? { version: prev.version, title: prev.title, body: prev.body ?? "" } : null },
    });
  }
  const qs = await ctx.db
    .select({ id: questions.id, ref: questions.externalRef, componentRef: sql<string>`coalesce(${questions.curriculumComponentRef}, ${questionBanks.curriculumComponentRef})`, currentVersionId: questions.currentVersionId })
    .from(questions)
    .innerJoin(questionBanks, eq(questionBanks.id, questions.bankId))
    .innerJoin(sectionPoolQuestions, eq(sectionPoolQuestions.questionId, questions.id))
    .innerJoin(sectionQuestionPools, eq(sectionQuestionPools.id, sectionPoolQuestions.poolId))
    .where(and(eq(sectionQuestionPools.sectionId, sectionId), ne(questions.status, "retired")))
    .orderBy(asc(questions.externalRef), asc(questions.createdAt));
  items.push(...(await questionItems(ctx, qs)));
  return { kind: "section", title: s.title, ref: s.externalRef ?? "", module: await moduleOf(ctx, s.moduleId), outcomes: s.outcomes, items };
}

/** Assessment-bank questions of one curriculum topic (questions not tied to a lesson). */
export async function reviewTopic(ctx: Ctx, actor: AccessContext | null, moduleId: string, topicRef: string): Promise<ReviewPage> {
  await authorize(ctx, actor, REVIEWERS, "content.review.view");
  if (!isUuid(moduleId)) throw new ReviewError("not_found", "Module not found.");
  const mod = await moduleOf(ctx, moduleId);
  const rows = await ctx.db
    .select({ id: questions.id, ref: questions.externalRef, componentRef: questionBanks.curriculumComponentRef, currentVersionId: questions.currentVersionId })
    .from(questions)
    .innerJoin(questionBanks, eq(questionBanks.id, questions.bankId))
    .where(and(eq(questionBanks.moduleId, moduleId), sql`${checkSectionOf} IS NULL`, ne(questions.status, "retired")))
    .orderBy(asc(questionBanks.curriculumComponentRef), asc(questions.externalRef), asc(questions.createdAt));
  const qs = rows.filter((r) => topicOf(r.componentRef) === topicRef);
  if (qs.length === 0) throw new ReviewError("not_found", "No questions for that topic.");
  return { kind: "topic", title: `Assessment questions: ${topicRef}`, ref: topicRef, module: mod, outcomes: [], items: await questionItems(ctx, qs) };
}

/** A practical brief with its variants, criteria and (staff-only) marking guide. */
export async function reviewBrief(ctx: Ctx, actor: AccessContext | null, briefId: string): Promise<ReviewPage> {
  await authorize(ctx, actor, REVIEWERS, "content.review.view");
  if (!isUuid(briefId)) throw new ReviewError("not_found", "Brief not found.");
  const [b] = await ctx.db.select().from(practicalBriefs).where(eq(practicalBriefs.id, briefId));
  if (!b) throw new ReviewError("not_found", "Brief not found.");
  const criteria = await ctx.db
    .select({ code: briefCriteria.code, label: briefCriteria.label, guidance: briefCriteria.guidance })
    .from(briefCriteria)
    .where(eq(briefCriteria.briefId, briefId))
    .orderBy(asc(briefCriteria.sortOrder));
  const variants = await ctx.db
    .select({ label: briefVariants.label, instructions: briefVariants.variantInstructions })
    .from(briefVariants)
    .where(eq(briefVariants.briefId, briefId))
    .orderBy(asc(briefVariants.label));
  const status = await statusesFor(ctx, [{ type: "practical_brief", id: briefId, version: 1 }]);
  const flags = (await flagsOn(ctx, "practical_brief", [briefId])).get(briefId) ?? [];
  return {
    kind: "brief",
    title: b.title,
    ref: b.externalRef ?? "",
    module: await moduleOf(ctx, b.moduleId),
    outcomes: [],
    items: [
      {
        type: "practical_brief",
        id: briefId,
        version: 1,
        editedInLms: Boolean(b.editedInLmsAt),
        status: status.get(key("practical_brief", briefId, 1))!,
        flags,
        content: {
          kind: "brief",
          title: b.title,
          instructions: b.instructions,
          mode: b.mode,
          published: b.status === "published",
          criteria,
          variants,
          markingGuide: b.markingGuide,
        },
      },
    ],
  };
}

/**
 * Which items on a page "Approve all" covers for this reviewer: waiting for
 * their stage, not sent back (those are decided one at a time), no open notes,
 * and for moderators not one they approved as the assessor.
 */
export function approvableAll(items: ReviewItem[], stage: ApprovalStage, userId: string, superAdmin = false): ReviewItem[] {
  return items.filter(
    (i) =>
      i.status.waitingFor === stage &&
      !i.status.sentBack &&
      !i.flags.some((f) => f.status === "open") &&
      // Super admins may approve both stages (design.md §14, 2026-12-05).
      !(stage === "moderator" && !superAdmin && i.status.assessor?.reviewerId === userId),
  );
}

// ---------------------------------------------------------------------------
// Lesson-text editor (assessors)
// ---------------------------------------------------------------------------

export async function getTextForEdit(ctx: Ctx, actor: AccessContext | null, itemId: string) {
  await authorize(ctx, actor, TEXT_EDITOR, "content.text.view");
  if (!isUuid(itemId)) throw new ReviewError("not_found", "Lesson text not found.");
  const [item] = await ctx.db.select().from(contentItems).where(eq(contentItems.id, itemId));
  if (!item || item.kind !== "text") throw new ReviewError("not_found", "Lesson text not found.");
  const [s] = await ctx.db.select({ title: sections.title, ref: sections.externalRef }).from(sections).where(eq(sections.id, item.sectionId));
  return { item, section: { id: item.sectionId, title: s!.title, ref: s!.ref } };
}

/**
 * Save an edit as a new draft version (the version shown is never changed),
 * marked as edited in the LMS so a re-import leaves it alone. It goes through
 * assessor and moderator approval again (ADR-019).
 */
export async function saveSectionText(
  ctx: Ctx,
  actor: AccessContext | null,
  baseItemId: string,
  input: { title: string; body: string },
): Promise<{ itemId: string; version: number }> {
  const a = await authorize(ctx, actor, TEXT_EDITOR, "content.text.edit");
  const title = input.title.trim();
  const body = input.body.replace(/\r\n/g, "\n").trim();
  if (!title) throw new ReviewError("invalid", "Give the lesson a title.");
  if (title.length > 300) throw new ReviewError("invalid", "The title is too long (300 characters at most).");
  if (!body) throw new ReviewError("invalid", "The lesson text is empty.");
  const issues = validateMarkdown(body);
  if (issues.length) throw new ReviewError("invalid", issues.map((i) => `Line ${i.line}: ${i.message}`).join(" "));
  const { item: base } = await getTextForEdit(ctx, a, baseItemId);
  const result = await ctx.db.transaction(async (tx) => {
    const [newest] = await tx
      .select({ id: contentItems.id, version: contentItems.version })
      .from(contentItems)
      .where(and(eq(contentItems.sectionId, base.sectionId), eq(contentItems.kind, "text"), eq(contentItems.sortOrder, base.sortOrder)))
      .orderBy(desc(contentItems.version))
      .limit(1)
      .for("update");
    if (newest!.id !== base.id) throw new ReviewError("stale", "Someone saved a newer version of this text. Open the newest version and edit that.");
    if (base.title === title && (base.body ?? "") === body) throw new ReviewError("invalid", "Nothing changed.");
    const [row] = await tx
      .insert(contentItems)
      .values({ sectionId: base.sectionId, kind: "text", title, body, sortOrder: base.sortOrder, status: "draft", version: newest!.version + 1, editedInLms: true })
      .returning({ id: contentItems.id, version: contentItems.version });
    return row!;
  });
  await writeAudit(ctx, {
    action: "content.text.edited",
    actorId: a.userId,
    entityType: "content_item",
    entityId: result.id,
    after: { sectionId: base.sectionId, version: result.version, fromVersion: base.version },
  });
  return { itemId: result.id, version: result.version };
}
