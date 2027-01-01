import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import {
  answerOptions,
  assessmentBlueprints,
  blueprintRules,
  modules,
  qualifications,
  questions,
  questionVersions,
  sectionPoolQuestions,
  sectionQuestionPools,
} from "db";
import { type AccessContext, PREVIEW_ROLES, type Requirement } from "@/lib/access";
import { drawPaper, PoolTooSmallError } from "@/lib/paper";
import { orderOptions, rngFromSeed } from "@/lib/randomization";
import { courseBookHref } from "./courseBook";
import { finalPassed, rulesWithQuestions } from "./assessments";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { hmacHex, sha256Hex } from "./crypto";
import {
  type OutlineModule,
  type SectionContent,
  hasLearnerGuide,
  loadOutline,
  loadSectionContent,
  loadSectionRow,
} from "./learning";
import { currentGuide } from "./complianceDocs";
import { SIGNED_URL_TTL_MS, evidenceStore } from "./evidenceStore";
import { SECTION_CHECK_MAX_ATTEMPTS, type CheckOption } from "./sectionCheck";

/**
 * Course preview (design.md §14, 2026-12-06): super admins, SDP admins,
 * assessors and moderators walk through a course exactly as a learner sees it
 * (published content only), without enrolling. NOTHING here writes to the
 * database: no enrolment, no section progress, no attempts or attempt items
 * (so no question version is stamped as served), no audit rows.
 *
 * Checks and exam papers are stateless. The browser gets opaque option tokens
 * (an HMAC of the viewer, question version, a per-render nonce or paper seed,
 * and the option), never option ids, correctness or explanations; grading
 * recomputes the tokens on the server. The answer comes back in the URL of a
 * plain GET form, so the pages work without JavaScript.
 */

export class PreviewError extends Error {
  constructor(
    public readonly code: "not_found",
    message: string,
  ) {
    super(message);
    this.name = "PreviewError";
  }
}

export const PREVIEW: Requirement = {
  kind: "roles",
  anyOf: PREVIEW_ROLES,
  stepUp: true,
};

type Ctx = Pick<ServerCtx, "db" | "ipHash" | "config">;

const TOKEN_LENGTH = 22;
const NONCE_RE = /^[A-Za-z0-9_-]{8,40}$/;
const SEED_RE = /^[0-9a-f]{32,64}$/;

function optionToken(
  ctx: Ctx,
  actor: AccessContext,
  scope: string,
  versionId: string,
  optionId: string,
): string {
  return hmacHex(
    ctx.config.sessionSecret,
    `preview:${scope}:${actor.userId}:${versionId}:${optionId}`,
  ).slice(0, TOKEN_LENGTH);
}

const newNonce = () => randomBytes(12).toString("base64url");

/** A fresh random paper seed for the final exam preview. */
export const newPaperSeed = () => randomBytes(16).toString("hex");

export const isPaperSeed = (s: string | undefined): s is string =>
  typeof s === "string" && SEED_RE.test(s);

function positiveInt(v: string | undefined, fallback: number, max: number) {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : fallback;
}

// ---------------------------------------------------------------------------
// Course page and lessons
// ---------------------------------------------------------------------------

export type PreviewExamInfo = {
  title: string;
  questionCount: number;
  passMarkPercent: number;
  timeLimitMinutes: number | null;
};

export type PreviewProgramme = {
  qualification: { id: string; title: string; kind: "accredited" | "short_course" };
  outline: OutlineModule[];
  firstSectionId: string | null;
  finalExam: PreviewExamInfo | null;
  /** A current learner guide exists, so the preview button downloads it (2026-12-23). */
  hasGuide: boolean;
  /** Where the "Digital book" button goes; null when the course has none (2027-01-01). */
  bookHref: string | null;
};

async function finalBlueprint(ctx: Pick<ServerCtx, "db">, qualificationId: string) {
  const [bp] = await ctx.db
    .select({ bp: assessmentBlueprints })
    .from(assessmentBlueprints)
    .innerJoin(modules, eq(modules.id, assessmentBlueprints.moduleId))
    .where(
      and(
        eq(modules.qualificationId, qualificationId),
        eq(assessmentBlueprints.status, "published"),
        sql`${assessmentBlueprints.kind}::text = 'final'`,
      ),
    )
    .limit(1);
  return bp?.bp ?? null;
}

async function examInfo(
  ctx: Pick<ServerCtx, "db">,
  bp: typeof assessmentBlueprints.$inferSelect,
): Promise<PreviewExamInfo> {
  const [r] = await ctx.db
    .select({ n: sql<number>`coalesce(sum(${blueprintRules.questionCount}), 0)::int` })
    .from(blueprintRules)
    .where(eq(blueprintRules.blueprintId, bp.id));
  return {
    title: bp.title,
    questionCount: Number(r?.n ?? 0),
    passMarkPercent: bp.passMarkPercent,
    timeLimitMinutes: bp.timeLimitMinutes,
  };
}

/** The course page in preview: outline (nothing started) and, for short courses, the final exam. */
export async function previewProgramme(
  ctx: Ctx,
  actor: AccessContext | null,
  qualificationId: string,
): Promise<PreviewProgramme> {
  await authorize(ctx, actor, PREVIEW, "preview.course");
  const [q] = await ctx.db
    .select({ id: qualifications.id, title: qualifications.title, kind: qualifications.kind })
    .from(qualifications)
    .where(eq(qualifications.id, qualificationId));
  if (!q) throw new PreviewError("not_found", "Course not found.");
  const outline = await loadOutline(ctx, qualificationId, []);
  const bp = q.kind === "short_course" ? await finalBlueprint(ctx, qualificationId) : null;
  return {
    qualification: q,
    outline,
    firstSectionId: outline.flatMap((m) => m.sections)[0]?.id ?? null,
    finalExam: bp ? await examInfo(ctx, bp) : null,
    hasGuide: await hasLearnerGuide(ctx, qualificationId),
    bookHref: await courseBookHref(ctx, qualificationId),
  };
}

/** A 5-minute download link to the course's learner guide for staff previewing the course (nothing is recorded). */
export async function previewGuideUrl(ctx: Ctx, actor: AccessContext | null, qualificationId: string): Promise<string> {
  await authorize(ctx, actor, PREVIEW, "preview.guide");
  const g = await currentGuide(ctx, qualificationId);
  if (!g) throw new PreviewError("not_found", "No learner guide has been uploaded for this course.");
  return evidenceStore().signedGetUrl(g.storagePathname, SIGNED_URL_TTL_MS, { download: true });
}

/** A lesson in preview: the learner's content, read-only (no visit or progress recorded). */
export async function previewSection(
  ctx: Ctx,
  actor: AccessContext | null,
  sectionId: string,
): Promise<SectionContent & { unapprovedItems: number }> {
  await authorize(ctx, actor, PREVIEW, "preview.section");
  let row;
  try {
    row = await loadSectionRow(ctx, sectionId);
  } catch {
    throw new PreviewError("not_found", "Section not found.");
  }
  return loadSectionContent(ctx, row, [], { includeDrafts: true });
}

// ---------------------------------------------------------------------------
// Section check
// ---------------------------------------------------------------------------

/** What the browser may receive. No option ids or answers until graded. */
export type PreviewCheckView =
  | { state: "none" }
  | {
      state: "question";
      /** 1-based position in the section's pool, and the pool size. */
      position: number;
      total: number;
      tryNo: number;
      maxAttempts: number;
      nonce: string;
      stem: string;
      options: CheckOption[];
      /** The submitted token didn't match (the question changed, or a stale link). */
      invalid: boolean;
    }
  | {
      state: "result";
      position: number;
      total: number;
      tryNo: number;
      maxAttempts: number;
      nonce: string;
      stem: string;
      options: CheckOption[];
      correct: boolean;
      chosenToken: string;
      correctToken: string | null;
      explanation: string | null;
      canRetry: boolean;
    };

export type PreviewCheckInput = { q?: string; t?: string; n?: string; a?: string };

/**
 * The section's pool in a stable order (package reference, then id): the
 * questions learners can be served (active, single answer, current version).
 */
async function orderedPool(ctx: Pick<ServerCtx, "db">, sectionId: string) {
  return ctx.db
    .select({
      questionId: questions.id,
      versionId: questionVersions.id,
      stem: questionVersions.stem,
      feedback: questionVersions.feedback,
    })
    .from(sectionQuestionPools)
    .innerJoin(sectionPoolQuestions, eq(sectionPoolQuestions.poolId, sectionQuestionPools.id))
    .innerJoin(questions, eq(questions.id, sectionPoolQuestions.questionId))
    .innerJoin(questionVersions, eq(questionVersions.id, questions.currentVersionId))
    .where(
      and(
        eq(sectionQuestionPools.sectionId, sectionId),
        eq(questions.status, "active"),
        isNotNull(questions.currentVersionId),
        eq(questionVersions.type, "single"),
      ),
    )
    .orderBy(sql`${questions.externalRef} ASC NULLS LAST`, asc(questions.id));
}

/**
 * The preview check card from the URL: `q` pool position (from 1), `t` try
 * number, `n` the nonce that fixed the option order and tokens, `a` the chosen
 * token. Without `a` it shows the question; with a matching `a` it grades it.
 */
export async function previewCheck(
  ctx: Ctx,
  actor: AccessContext | null,
  sectionId: string,
  input: PreviewCheckInput,
): Promise<PreviewCheckView> {
  const a = await authorize(ctx, actor, PREVIEW, "preview.check");
  const pool = await orderedPool(ctx, sectionId);
  if (pool.length === 0) return { state: "none" };
  const position = positiveInt(input.q, 1, pool.length);
  const tryNo = positiveInt(input.t, 1, SECTION_CHECK_MAX_ATTEMPTS);
  const q = pool[position - 1]!;
  const answered = typeof input.a === "string" && input.a.length > 0;
  const nonce = answered && input.n && NONCE_RE.test(input.n) ? input.n : newNonce();

  const opts = await ctx.db
    .select({
      id: answerOptions.id,
      label: answerOptions.label,
      isCorrect: answerOptions.isCorrect,
      pinnedPosition: answerOptions.pinnedPosition,
      authorOrder: answerOptions.authorOrder,
    })
    .from(answerOptions)
    .where(eq(answerOptions.questionVersionId, q.versionId));
  const ordered = orderOptions(opts, rngFromSeed(sha256Hex(`${nonce}:${q.versionId}`)));
  const scope = `check:${nonce}`;
  const withTokens = ordered.map((o) => ({
    ...o,
    token: optionToken(ctx, a, scope, q.versionId, o.id),
  }));
  const options: CheckOption[] = withTokens.map((o) => ({ token: o.token, label: o.label }));
  const base = {
    position,
    total: pool.length,
    tryNo,
    maxAttempts: SECTION_CHECK_MAX_ATTEMPTS,
    nonce,
    stem: q.stem,
    options,
  };

  const chosen = answered ? withTokens.find((o) => o.token === input.a) : undefined;
  if (!chosen) return { state: "question", ...base, invalid: answered };
  return {
    state: "result",
    ...base,
    correct: chosen.isCorrect,
    chosenToken: chosen.token,
    correctToken: withTokens.find((o) => o.isCorrect)?.token ?? null,
    explanation: q.feedback,
    canRetry: !chosen.isCorrect && tryNo < SECTION_CHECK_MAX_ATTEMPTS,
  };
}

// ---------------------------------------------------------------------------
// Short-course final exam
// ---------------------------------------------------------------------------

export type PreviewPaperItem = {
  position: number;
  type: "single" | "multi";
  stem: string;
  options: CheckOption[];
};

export type PreviewPaper =
  | { state: "none" }
  | { state: "not_ready"; exam: PreviewExamInfo }
  | { state: "paper"; exam: PreviewExamInfo; items: PreviewPaperItem[] };

export type PreviewResultItem = {
  position: number;
  type: "single" | "multi";
  stem: string;
  options: { label: string; chosen: boolean; correct: boolean }[];
  isCorrect: boolean;
  explanation: string | null;
};

export type PreviewResult = {
  exam: PreviewExamInfo;
  raw: number;
  max: number;
  percent: number;
  passed: boolean;
  items: PreviewResultItem[];
};

async function drawn(ctx: Ctx, actor: AccessContext, qualificationId: string, seed: string) {
  const [q] = await ctx.db
    .select({ kind: qualifications.kind })
    .from(qualifications)
    .where(eq(qualifications.id, qualificationId));
  if (!q) throw new PreviewError("not_found", "Course not found.");
  const bp = q.kind === "short_course" ? await finalBlueprint(ctx, qualificationId) : null;
  if (!bp) return null;
  const exam = await examInfo(ctx, bp);
  try {
    // Fresh paper every time: no history, so the draw is the same as a learner's first attempt.
    const paper = drawPaper({ seed, rules: await rulesWithQuestions(ctx, bp.id, bp.kind) });
    return { exam, paper };
  } catch (e) {
    if (e instanceof PoolTooSmallError) return { exam, paper: null };
    throw e;
  }
}

async function paperDetails(ctx: Pick<ServerCtx, "db">, versionIds: string[]) {
  if (versionIds.length === 0) return { versions: new Map(), options: new Map() };
  const vs = await ctx.db
    .select({
      id: questionVersions.id,
      stem: questionVersions.stem,
      type: questionVersions.type,
      maxMarks: questionVersions.maxMarks,
      feedback: questionVersions.feedback,
    })
    .from(questionVersions)
    .where(inArray(questionVersions.id, versionIds));
  const os = await ctx.db
    .select({ id: answerOptions.id, label: answerOptions.label, isCorrect: answerOptions.isCorrect })
    .from(answerOptions)
    .where(inArray(answerOptions.questionVersionId, versionIds));
  return {
    versions: new Map(vs.map((v) => [v.id, v])),
    options: new Map(os.map((o) => [o.id, o])),
  };
}

/** A freshly drawn final exam paper for `seed`, as the learner's browser would get it. */
export async function previewPaper(
  ctx: Ctx,
  actor: AccessContext | null,
  qualificationId: string,
  seed: string,
): Promise<PreviewPaper> {
  const a = await authorize(ctx, actor, PREVIEW, "preview.exam");
  if (!isPaperSeed(seed)) throw new PreviewError("not_found", "Paper not found.");
  const d = await drawn(ctx, a, qualificationId, seed);
  if (!d) return { state: "none" };
  if (!d.paper) return { state: "not_ready", exam: d.exam };
  const { versions, options } = await paperDetails(ctx, d.paper.items.map((i) => i.versionId));
  const scope = `exam:${seed}`;
  return {
    state: "paper",
    exam: d.exam,
    items: d.paper.items.map((it) => ({
      position: it.position,
      type: versions.get(it.versionId)!.type === "multi" ? "multi" : "single",
      stem: versions.get(it.versionId)!.stem,
      options: it.options.map((o) => ({
        token: optionToken(ctx, a, scope, it.versionId, o.id),
        label: options.get(o.id)!.label,
      })),
    })),
  };
}

/**
 * Grade a preview paper: re-draw it from the seed, match the submitted tokens
 * and mark it the way a learner's final exam is marked (every correct option
 * and nothing else). Returns the score and every answer; saves nothing.
 */
export async function gradePreviewPaper(
  ctx: Ctx,
  actor: AccessContext | null,
  qualificationId: string,
  seed: string,
  answers: ReadonlyMap<number, readonly string[]>,
): Promise<PreviewResult | null> {
  const a = await authorize(ctx, actor, PREVIEW, "preview.exam");
  if (!isPaperSeed(seed)) throw new PreviewError("not_found", "Paper not found.");
  const d = await drawn(ctx, a, qualificationId, seed);
  if (!d?.paper) return null;
  const { versions, options } = await paperDetails(ctx, d.paper.items.map((i) => i.versionId));
  const scope = `exam:${seed}`;
  let raw = 0;
  let max = 0;
  const items: PreviewResultItem[] = d.paper.items.map((it) => {
    const v = versions.get(it.versionId)!;
    const sent = new Set(answers.get(it.position) ?? []);
    const rows = it.options.map((o) => {
      const opt = options.get(o.id)!;
      return {
        label: opt.label,
        correct: opt.isCorrect,
        chosen: sent.has(optionToken(ctx, a, scope, it.versionId, o.id)),
      };
    });
    const chosen = rows.filter((r) => r.chosen);
    const correct = rows.filter((r) => r.correct);
    const ok =
      chosen.length > 0 &&
      chosen.length === correct.length &&
      chosen.every((r) => r.correct);
    max += v.maxMarks;
    if (ok) raw += v.maxMarks;
    return {
      position: it.position,
      type: v.type === "multi" ? "multi" : "single",
      stem: v.stem,
      options: rows,
      isCorrect: ok,
      explanation: v.feedback,
    };
  });
  return {
    exam: d.exam,
    raw,
    max,
    percent: max > 0 ? Math.floor((raw * 100) / max) : 0,
    passed: finalPassed({ status: "graded", scoreRaw: raw, scoreMax: max }, d.exam.passMarkPercent),
    items,
  };
}
