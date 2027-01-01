import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import {
  announcements,
  assessmentAttempts,
  assessmentDays,
  cohorts,
  contentItems,
  enrolments,
  learnerGuides,
  modules,
  qualifications,
  sectionAudio,
  sectionProgress,
  sectionQuestionPools,
  sections,
  users,
} from "db";
import type { AccessContext } from "@/lib/access";
import {
  type AudioLanguage,
  DEFAULT_AUDIO_LANGUAGE,
  isAudioLanguage,
} from "@/lib/audioLanguages";
import { groupPhase, sastToday } from "@/lib/intake";
import { courseBookHref } from "./courseBook";
import type { ServerCtx } from "./context";
import { type SectionNarration, narrationForSection } from "./sectionAudio";

/**
 * Learner-facing reads and progress writes. Every function checks that the
 * learner is enrolled (active enrolment) in the programme the data belongs to.
 */

export class LearningError extends Error {
  constructor(
    public readonly code: "not_enrolled" | "not_found" | "check_required" | "group_waiting" | "group_closed",
    message: string,
    /** For group_waiting / group_closed: the course, so pages can send the learner to its page. */
    public readonly qualificationId?: string,
  ) {
    super(message);
    this.name = "LearningError";
  }
}

export type SectionState = "not_started" | "in_progress" | "complete";
export type ProgrammeStatus =
  | "not_started"
  | "in_progress"
  | "learning_complete";

export type OutlineSection = { id: string; title: string; state: SectionState };
export type OutlineModule = {
  id: string;
  code: string;
  title: string;
  type: "knowledge" | "practical";
  sections: OutlineSection[];
  completed: number;
};

type ProgressRow = {
  sectionId: string;
  lastViewedAt: Date;
  completedAt: Date | null;
  scrollPercent: number;
};

export async function loadOutline(
  ctx: Pick<ServerCtx, "db">,
  qualificationId: string,
  progress: ProgressRow[],
): Promise<OutlineModule[]> {
  const rows = await ctx.db
    .select({
      moduleId: modules.id,
      code: modules.code,
      moduleTitle: modules.title,
      type: modules.type,
      sectionId: sections.id,
      sectionTitle: sections.title,
    })
    .from(modules)
    .leftJoin(sections, eq(sections.moduleId, modules.id))
    .where(eq(modules.qualificationId, qualificationId))
    .orderBy(
      asc(modules.sortOrder),
      asc(modules.code),
      asc(sections.sortOrder),
      asc(sections.title),
    );

  const byId = new Map(progress.map((p) => [p.sectionId, p]));
  const out: OutlineModule[] = [];
  for (const r of rows) {
    let m = out.at(-1);
    if (!m || m.id !== r.moduleId) {
      m = {
        id: r.moduleId,
        code: r.code,
        title: r.moduleTitle,
        type: r.type,
        sections: [],
        completed: 0,
      };
      out.push(m);
    }
    if (!r.sectionId) continue;
    const p = byId.get(r.sectionId);
    const state: SectionState = p?.completedAt
      ? "complete"
      : p
        ? "in_progress"
        : "not_started";
    if (state === "complete") m.completed++;
    m.sections.push({ id: r.sectionId, title: r.sectionTitle ?? "", state });
  }
  return out;
}

async function loadProgress(
  ctx: Pick<ServerCtx, "db">,
  enrolmentId: string,
): Promise<ProgressRow[]> {
  return ctx.db
    .select({
      sectionId: sectionProgress.sectionId,
      lastViewedAt: sectionProgress.lastViewedAt,
      completedAt: sectionProgress.completedAt,
      scrollPercent: sectionProgress.scrollPercent,
    })
    .from(sectionProgress)
    .where(eq(sectionProgress.enrolmentId, enrolmentId));
}

/**
 * Where "Continue" goes: the most recently viewed section; if that one is
 * complete, the next incomplete section after it; with no progress, the first.
 */
export function continueTarget(
  outline: OutlineModule[],
  progress: ProgressRow[],
): { sectionId: string; resume: boolean } | null {
  const flat = outline.flatMap((m) => m.sections);
  if (flat.length === 0) return null;
  const last = [...progress].sort(
    (a, b) => b.lastViewedAt.getTime() - a.lastViewedAt.getTime(),
  )[0];
  if (!last) return { sectionId: flat[0]!.id, resume: false };
  if (!last.completedAt) return { sectionId: last.sectionId, resume: true };
  const idx = flat.findIndex((s) => s.id === last.sectionId);
  const after = [...flat.slice(idx + 1), ...flat.slice(0, Math.max(0, idx))];
  const next = after.find((s) => s.state !== "complete");
  return next
    ? { sectionId: next.id, resume: next.state === "in_progress" }
    : { sectionId: last.sectionId, resume: false };
}

export type ProgrammeSummary = {
  enrolmentId: string;
  cohortName: string;
  qualificationId: string;
  qualificationTitle: string;
  totalSections: number;
  completedSections: number;
  modulesTotal: number;
  modulesLearningComplete: number;
  modulesCompetent: number;
  status: ProgrammeStatus;
  continueTo: { sectionId: string; resume: boolean } | null;
  /** Monthly groups (ADR-025): where the group is; self_paced otherwise. */
  access: GroupAccess;
  /** The qualification has a current learner guide PDF, so the card offers a download (2026-12-23). */
  hasGuide: boolean;
  /** Where the "Digital book" button goes; null when the course has none (2027-01-01). */
  bookHref: string | null;
};

/** Whether the qualification has a current (not archived) learner guide. */
export async function hasLearnerGuide(ctx: Pick<ServerCtx, "db">, qualificationId: string): Promise<boolean> {
  const [g] = await ctx.db
    .select({ id: learnerGuides.id })
    .from(learnerGuides)
    .where(and(eq(learnerGuides.qualificationId, qualificationId), isNull(learnerGuides.archivedAt)))
    .limit(1);
  return Boolean(g);
}

/** One card per programme on Home (design-gate decision 2026-11-08). */
export async function listProgrammes(
  ctx: Pick<ServerCtx, "db"> & Partial<Pick<ServerCtx, "now">>,
  actor: AccessContext,
): Promise<ProgrammeSummary[]> {
  const today = sastToday(ctx.now?.() ?? new Date());
  const rows = await ctx.db
    .select({
      enrolmentId: enrolments.id,
      cohortName: cohorts.name,
      qualificationId: qualifications.id,
      qualificationTitle: qualifications.title,
      rolling: cohorts.rolling,
      startsOn: cohorts.startsOn,
      endsOn: cohorts.endsOn,
    })
    .from(enrolments)
    .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
    .innerJoin(qualifications, eq(qualifications.id, cohorts.qualificationId))
    .where(
      and(eq(enrolments.userId, actor.userId), eq(enrolments.status, "active")),
    )
    .orderBy(asc(qualifications.title));

  const result: ProgrammeSummary[] = [];
  for (const { rolling, startsOn, endsOn, ...r } of rows) {
    const access: GroupAccess = {
      phase: rolling ? groupPhase(today, startsOn, endsOn) : "self_paced",
      startsOn,
      endsOn,
      completed: false,
    };
    const progress = await loadProgress(ctx, r.enrolmentId);
    const outline = await loadOutline(ctx, r.qualificationId, progress);
    const totalSections = outline.reduce((n, m) => n + m.sections.length, 0);
    const completedSections = outline.reduce((n, m) => n + m.completed, 0);
    const modulesLearningComplete = outline.filter(
      (m) => m.sections.length > 0 && m.completed === m.sections.length,
    ).length;
    const modulesCompetent = await countCompetentModules(ctx, r.enrolmentId);
    result.push({
      ...r,
      totalSections,
      completedSections,
      modulesTotal: outline.length,
      modulesLearningComplete,
      modulesCompetent,
      status:
        completedSections === 0 && progress.length === 0
          ? "not_started"
          : totalSections > 0 && completedSections === totalSections
            ? "learning_complete"
            : "in_progress",
      continueTo:
        access.phase === "closed"
          ? null
          : access.phase === "waiting"
            ? firstOf(outline)
            : continueTarget(outline, progress),
      access,
      hasGuide: await hasLearnerGuide(ctx, r.qualificationId),
      bookHref: await courseBookHref(ctx, r.qualificationId),
    });
  }
  return result;
}

/** Modules with a RELEASED "competent" decision (released only after moderation). */
async function countCompetentModules(
  ctx: Pick<ServerCtx, "db">,
  enrolmentId: string,
): Promise<number> {
  const rows = await ctx.db.execute<{ n: number }>(sql`
    select count(distinct module_id)::int as n from (
      select b.module_id
        from assessment_decisions d
        join assessment_attempts a on a.id = d.attempt_id
        join assessment_blueprints b on b.id = a.blueprint_id
       where a.enrolment_id = ${enrolmentId} and d.released_at is not null and d.outcome = 'competent'
         and not exists (select 1 from assessment_decisions n where n.supersedes_id = d.id)
      union
      select pb.module_id
        from assessment_decisions d
        join submissions s on s.id = d.submission_id
        join practical_briefs pb on pb.id = s.brief_id
       where s.enrolment_id = ${enrolmentId} and d.released_at is not null and d.outcome = 'competent'
         and not exists (select 1 from assessment_decisions n where n.supersedes_id = d.id)
    ) m
  `);
  return Number(rows[0]?.n ?? 0);
}

/**
 * What the learner is about to do, for monthly groups (ADR-025):
 * - outline: the course page (always shown; it explains waiting or closed);
 * - section: a lesson (before the start only the first one; nothing after the close);
 * - results: assessment lists, results and the certificate (after the close only if completed);
 * - work: starting or answering an assessment or task (only while the group is open).
 */
export type EnrolmentUse =
  | { kind: "outline" }
  | { kind: "section"; sectionId: string }
  | { kind: "results" }
  | { kind: "work" };

export type GroupAccess = {
  /** self_paced: not a monthly group (open or fixed cohort): no date gating. */
  phase: "self_paced" | "waiting" | "open" | "closed";
  startsOn: string;
  endsOn: string | null;
  completed: boolean;
};

/**
 * The learner's current enrolment for a programme, or throw. With monthly
 * groups a learner can have several enrolments (deferred, moved, a later
 * group); the newest group wins. Rolling groups are gated by their dates.
 */
export async function requireEnrolment(
  ctx: Pick<ServerCtx, "db"> & Partial<Pick<ServerCtx, "now">>,
  actor: AccessContext,
  qualificationId: string,
  use: EnrolmentUse = { kind: "work" },
): Promise<{ enrolmentId: string; cohortId: string; access: GroupAccess }> {
  const [row] = await ctx.db
    .select({
      enrolmentId: enrolments.id,
      cohortId: enrolments.cohortId,
      status: enrolments.status,
      rolling: cohorts.rolling,
      startsOn: cohorts.startsOn,
      endsOn: cohorts.endsOn,
    })
    .from(enrolments)
    .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
    .where(
      and(
        eq(enrolments.userId, actor.userId),
        // Completed (a short course passed, ADR-022) keeps access to the course and its results.
        inArray(enrolments.status, ["active", "completed"]),
        eq(cohorts.qualificationId, qualificationId),
      ),
    )
    .orderBy(desc(cohorts.startsOn), desc(enrolments.enrolledAt))
    .limit(1);
  if (!row)
    throw new LearningError(
      "not_enrolled",
      "You're not enrolled in this programme.",
    );
  const completed = row.status === "completed";
  const phase = row.rolling ? groupPhase(sastToday(ctx.now?.() ?? new Date()), row.startsOn, row.endsOn) : "self_paced";
  const access: GroupAccess = { phase, startsOn: row.startsOn, endsOn: row.endsOn, completed };
  const result = { enrolmentId: row.enrolmentId, cohortId: row.cohortId, access };
  if (phase === "self_paced" || phase === "open" || use.kind === "outline") return result;
  if (phase === "closed") {
    if (use.kind === "results" && completed) return result;
    throw new LearningError("group_closed", "Your group has closed.", qualificationId);
  }
  // Waiting for the start: only the first lesson, as orientation.
  if (use.kind === "results") return result;
  if (use.kind === "section" && use.sectionId === (await firstSectionId(ctx, qualificationId))) return result;
  throw new LearningError("group_waiting", "Your group hasn't started yet.", qualificationId);
}

function firstOf(outline: OutlineModule[]): { sectionId: string; resume: boolean } | null {
  const first = outline.find((m) => m.sections.length > 0)?.sections[0];
  return first ? { sectionId: first.id, resume: false } : null;
}

/** The course's first lesson, in outline order. */
export async function firstSectionId(ctx: Pick<ServerCtx, "db">, qualificationId: string): Promise<string | null> {
  const [first] = await ctx.db
    .select({ id: sections.id })
    .from(sections)
    .innerJoin(modules, eq(modules.id, sections.moduleId))
    .where(eq(modules.qualificationId, qualificationId))
    .orderBy(asc(modules.sortOrder), asc(modules.code), asc(sections.sortOrder), asc(sections.title))
    .limit(1);
  return first?.id ?? null;
}

export async function getProgramme(
  ctx: Pick<ServerCtx, "db">,
  actor: AccessContext,
  qualificationId: string,
) {
  const { enrolmentId, access } = await requireEnrolment(ctx, actor, qualificationId, { kind: "outline" });
  const [q] = await ctx.db
    .select({ id: qualifications.id, title: qualifications.title, kind: qualifications.kind })
    .from(qualifications)
    .where(eq(qualifications.id, qualificationId));
  if (!q) throw new LearningError("not_found", "Programme not found.");
  const progress = await loadProgress(ctx, enrolmentId);
  const outline = await loadOutline(ctx, qualificationId, progress);
  return {
    qualification: q,
    outline,
    continueTo:
      access.phase === "closed" ? null : access.phase === "waiting" ? firstOf(outline) : continueTarget(outline, progress),
    access,
    hasGuide: await hasLearnerGuide(ctx, qualificationId),
    bookHref: await courseBookHref(ctx, qualificationId),
  };
}

export type SectionMedia = {
  id: string;
  kind: "audio" | "video";
  title: string;
  playbackId: string | null;
  durationSeconds: number | null;
  sizeBytes: number | null;
  transcript: string | null;
  transcriptIsSectionText: boolean;
  captionsLanguage: string | null;
};

export type SectionPage = {
  enrolmentId: string;
  qualification: {
    id: string;
    title: string;
    kind?: "accredited" | "short_course";
    /** Fundisa's coding panel on this programme's lessons (design.md §14, 2026-12-11). */
    codingPartner: boolean;
  };
  module: { id: string; code: string; title: string };
  section: { id: string; title: string };
  /** Markdown of the section's published text items, in order. */
  texts: { id: string; body: string }[];
  media: SectionMedia[];
  /** Generated narration of the section's audio script, when ready (sectionAudio.ts). */
  narration: SectionNarration | null;
  outline: OutlineModule[];
  position: { index: number; total: number };
  prevId: string | null;
  nextId: string | null;
  completedAt: Date | null;
  scrollPercent: number;
  hasCheck: boolean;
};

type SectionRow = {
  sectionId: string;
  sectionTitle: string;
  moduleId: string;
  moduleCode: string;
  moduleTitle: string;
  qualificationId: string;
  qualificationTitle: string;
  codingPartner: boolean;
};

/** The section with its module and programme, or throw not_found. */
export async function loadSectionRow(
  ctx: Pick<ServerCtx, "db">,
  sectionId: string,
): Promise<SectionRow> {
  const [row] = await ctx.db
    .select({
      sectionId: sections.id,
      sectionTitle: sections.title,
      moduleId: modules.id,
      moduleCode: modules.code,
      moduleTitle: modules.title,
      qualificationId: qualifications.id,
      qualificationTitle: qualifications.title,
      codingPartner: qualifications.codingPartner,
    })
    .from(sections)
    .innerJoin(modules, eq(modules.id, sections.moduleId))
    .innerJoin(qualifications, eq(qualifications.id, modules.qualificationId))
    .where(eq(sections.id, sectionId));
  if (!row) throw new LearningError("not_found", "Section not found.");
  return row;
}

export type SectionContent = Omit<
  SectionPage,
  "enrolmentId" | "completedAt" | "scrollPercent"
>;

/**
 * What a learner sees on a section page: published text and media, the
 * narration, the outline (states from `progress`) and the neighbours. Reads
 * only; shared by the learner page and the staff preview (preview.ts).
 */
export async function loadSectionContent(
  ctx: Pick<ServerCtx, "db">,
  row: SectionRow,
  progress: ProgressRow[],
  /**
   * Course preview (design.md §14, 2026-12-08): where a slot (kind +
   * position) has no published version yet, show its newest draft, so staff
   * can read a course before its content is approved. A draft edit of text
   * that is already published stays hidden. Learners only get published items.
   */
  { includeDrafts = false }: { includeDrafts?: boolean } = {},
): Promise<SectionContent & { unapprovedItems: number }> {
  const sectionId = row.sectionId;
  const rows = await ctx.db
    .select()
    .from(contentItems)
    .where(
      includeDrafts
        ? eq(contentItems.sectionId, sectionId)
        : and(
            eq(contentItems.sectionId, sectionId),
            eq(contentItems.status, "published"),
          ),
    )
    .orderBy(asc(contentItems.sortOrder), desc(contentItems.version));
  let items = rows;
  let unapprovedItems = 0;
  if (includeDrafts) {
    const slots = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      const key = `${r.kind}|${r.sortOrder}`;
      const seen = slots.get(key);
      // Rows come newest version first: keep that unless a published one turns up.
      if (!seen || (seen.status !== "published" && r.status === "published"))
        slots.set(key, r);
    }
    items = [...slots.values()].sort((a, b) => a.sortOrder - b.sortOrder);
    unapprovedItems = items.filter((i) => i.status !== "published").length;
  }
  const outline = await loadOutline(ctx, row.qualificationId, progress);
  const moduleSections =
    outline.find((m) => m.id === row.moduleId)?.sections ?? [];
  const flat = outline.flatMap((m) => m.sections);
  const idx = flat.findIndex((s) => s.id === sectionId);
  const [pool] = await ctx.db
    .select({ id: sectionQuestionPools.id })
    .from(sectionQuestionPools)
    .where(eq(sectionQuestionPools.sectionId, sectionId));
  const narration = await narrationForSection(
    ctx,
    sectionId,
    learnerAudioLanguage(),
  );

  return {
    qualification: {
      id: row.qualificationId,
      title: row.qualificationTitle,
      codingPartner: row.codingPartner,
    },
    module: { id: row.moduleId, code: row.moduleCode, title: row.moduleTitle },
    section: { id: row.sectionId, title: row.sectionTitle },
    texts: items
      .filter((i) => i.kind === "text" && i.body)
      .map((i) => ({ id: i.id, body: i.body! })),
    media: items
      .filter(
        (i): i is typeof i & { kind: "audio" | "video" } =>
          i.kind === "audio" || i.kind === "video",
      )
      .map((i) => ({
        id: i.id,
        kind: i.kind,
        title: i.title,
        playbackId: i.mediaPlaybackId,
        durationSeconds: i.durationSeconds,
        sizeBytes: i.mediaSizeBytes,
        transcript: i.transcript,
        transcriptIsSectionText: i.transcriptIsSectionText,
        captionsLanguage: i.captionsLanguage,
      })),
    narration,
    outline,
    position: {
      index: moduleSections.findIndex((s) => s.id === sectionId) + 1,
      total: moduleSections.length,
    },
    prevId: idx > 0 ? flat[idx - 1]!.id : null,
    nextId: idx >= 0 && idx < flat.length - 1 ? flat[idx + 1]!.id : null,
    hasCheck: Boolean(pool),
    unapprovedItems,
  };
}

/** Load a section for an enrolled learner and record the visit (for "Continue"). */
export async function getSectionPage(
  ctx: Pick<ServerCtx, "db" | "now">,
  actor: AccessContext,
  sectionId: string,
): Promise<SectionPage> {
  const row = await loadSectionRow(ctx, sectionId);
  const { enrolmentId } = await requireEnrolment(ctx, actor, row.qualificationId, { kind: "section", sectionId });

  await recordView(ctx, enrolmentId, sectionId);

  const progress = await loadProgress(ctx, enrolmentId);
  const content = await loadSectionContent(ctx, row, progress);
  const mine = progress.find((p) => p.sectionId === sectionId);
  return {
    ...content,
    enrolmentId,
    completedAt: mine?.completedAt ?? null,
    scrollPercent: mine?.scrollPercent ?? 0,
  };
}

export async function recordView(
  ctx: Pick<ServerCtx, "db" | "now">,
  enrolmentId: string,
  sectionId: string,
) {
  const now = ctx.now();
  await ctx.db
    .insert(sectionProgress)
    .values({ enrolmentId, sectionId, firstViewedAt: now, lastViewedAt: now })
    .onConflictDoUpdate({
      target: [sectionProgress.enrolmentId, sectionProgress.sectionId],
      set: { lastViewedAt: now },
    });
}

async function enrolmentForSection(
  ctx: Pick<ServerCtx, "db">,
  actor: AccessContext,
  sectionId: string,
) {
  const [row] = await ctx.db
    .select({ qualificationId: modules.qualificationId })
    .from(sections)
    .innerJoin(modules, eq(modules.id, sections.moduleId))
    .where(eq(sections.id, sectionId));
  if (!row) throw new LearningError("not_found", "Section not found.");
  return requireEnrolment(ctx, actor, row.qualificationId, { kind: "section", sectionId });
}

export async function saveScrollPosition(
  ctx: Pick<ServerCtx, "db" | "now">,
  actor: AccessContext,
  sectionId: string,
  percent: number,
): Promise<void> {
  const { enrolmentId } = await enrolmentForSection(ctx, actor, sectionId);
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  await ctx.db
    .update(sectionProgress)
    .set({ scrollPercent: clamped })
    .where(
      and(
        eq(sectionProgress.enrolmentId, enrolmentId),
        eq(sectionProgress.sectionId, sectionId),
      ),
    );
}

/**
 * "Mark as completed" (design.md §7): allowed once the section check has been
 * answered at least once, right or wrong. Sections without a check can be
 * completed directly.
 */
export async function completeSection(
  ctx: Pick<ServerCtx, "db" | "now">,
  actor: AccessContext,
  sectionId: string,
): Promise<void> {
  const { enrolmentId } = await enrolmentForSection(ctx, actor, sectionId);
  const [pool] = await ctx.db
    .select({ id: sectionQuestionPools.id })
    .from(sectionQuestionPools)
    .where(eq(sectionQuestionPools.sectionId, sectionId));
  if (pool) {
    const [answered] = await ctx.db
      .select({ id: assessmentAttempts.id })
      .from(assessmentAttempts)
      .where(
        and(
          eq(assessmentAttempts.enrolmentId, enrolmentId),
          eq(assessmentAttempts.sectionId, sectionId),
          eq(assessmentAttempts.status, "graded"),
        ),
      )
      .limit(1);
    if (!answered)
      throw new LearningError(
        "check_required",
        "Answer the check question first.",
      );
  }
  const now = ctx.now();
  await ctx.db
    .insert(sectionProgress)
    .values({
      enrolmentId,
      sectionId,
      firstViewedAt: now,
      lastViewedAt: now,
      completedAt: now,
    })
    .onConflictDoUpdate({
      target: [sectionProgress.enrolmentId, sectionProgress.sectionId],
      // Keep the first completion time.
      set: {
        completedAt: sql`coalesce(${sectionProgress.completedAt}, excluded.completed_at)`,
      },
    });
}

/** A published audio or video item, or throw not_found. No enrolment check. */
export async function publishedMedia(
  ctx: Pick<ServerCtx, "db">,
  contentItemId: string,
) {
  const [item] = await ctx.db
    .select({
      id: contentItems.id,
      sectionId: contentItems.sectionId,
      kind: contentItems.kind,
      playbackId: contentItems.mediaPlaybackId,
    })
    .from(contentItems)
    .where(
      and(
        eq(contentItems.id, contentItemId),
        eq(contentItems.status, "published"),
        inArray(contentItems.kind, ["audio", "video"]),
      ),
    );
  if (!item) throw new LearningError("not_found", "Media not found.");
  return item;
}

/** Published media item for an enrolled learner (for minting playback tokens). */
export async function getMediaForLearner(
  ctx: Pick<ServerCtx, "db">,
  actor: AccessContext,
  contentItemId: string,
) {
  const item = await publishedMedia(ctx, contentItemId);
  await enrolmentForSection(ctx, actor, item.sectionId);
  return item;
}

/**
 * The language a learner hears narration in. English for everyone today
 * (design decision 2026-12-03); a learner preference can replace this later.
 */
export function learnerAudioLanguage(): AudioLanguage {
  return DEFAULT_AUDIO_LANGUAGE;
}

/**
 * The stored file of a section's current narration (published section, ready
 * audio, current script). No enrolment check: callers check access first.
 */
export async function currentNarrationFile(
  ctx: Pick<ServerCtx, "db">,
  narrationId: string,
): Promise<{ pathname: string; sectionId: string }> {
  const [row] = await ctx.db
    .select({
      sectionId: sectionAudio.sectionId,
      language: sectionAudio.language,
      pathname: sectionAudio.blobPathname,
    })
    .from(sectionAudio)
    .where(and(eq(sectionAudio.id, narrationId), eq(sectionAudio.status, "ready")));
  if (!row || !isAudioLanguage(row.language))
    throw new LearningError("not_found", "Audio not found.");
  // Re-check through the same rule the page uses (current script, published section).
  const [published] = await ctx.db
    .select({ id: contentItems.id })
    .from(contentItems)
    .where(
      and(
        eq(contentItems.sectionId, row.sectionId),
        eq(contentItems.kind, "text"),
        eq(contentItems.status, "published"),
      ),
    )
    .limit(1);
  const current = await narrationForSection(ctx, row.sectionId, row.language);
  if (!published || current?.id !== narrationId || !row.pathname)
    throw new LearningError("not_found", "Audio not found.");
  return { pathname: row.pathname, sectionId: row.sectionId };
}

/** Stored narration file for an enrolled learner (playback link issued by the caller). */
export async function getNarrationForLearner(
  ctx: Pick<ServerCtx, "db">,
  actor: AccessContext,
  narrationId: string,
): Promise<{ pathname: string }> {
  const [row] = await ctx.db
    .select({ sectionId: sectionAudio.sectionId })
    .from(sectionAudio)
    .where(eq(sectionAudio.id, narrationId));
  if (!row) throw new LearningError("not_found", "Audio not found.");
  await enrolmentForSection(ctx, actor, row.sectionId);
  const { pathname } = await currentNarrationFile(ctx, narrationId);
  return { pathname };
}

/** "Coming up" on Home: upcoming assessment days and the latest announcement. */
export async function comingUp(
  ctx: Pick<ServerCtx, "db" | "now">,
  actor: AccessContext,
) {
  const mine = ctx.db
    .select({ cohortId: enrolments.cohortId })
    .from(enrolments)
    .where(
      and(eq(enrolments.userId, actor.userId), eq(enrolments.status, "active")),
    );
  const today = ctx.now().toISOString().slice(0, 10);
  const days = await ctx.db
    .select({
      id: assessmentDays.id,
      heldOn: assessmentDays.heldOn,
      venue: assessmentDays.venue,
      cohortName: cohorts.name,
    })
    .from(assessmentDays)
    .innerJoin(cohorts, eq(cohorts.id, assessmentDays.cohortId))
    .where(
      and(
        inArray(assessmentDays.cohortId, mine),
        gte(assessmentDays.heldOn, today),
      ),
    )
    .orderBy(asc(assessmentDays.heldOn))
    .limit(3);
  const [latest] = await ctx.db
    .select({
      id: announcements.id,
      title: announcements.title,
      body: announcements.body,
      publishedAt: announcements.publishedAt,
    })
    .from(announcements)
    .where(
      and(
        inArray(announcements.cohortId, mine),
        isNotNull(announcements.publishedAt),
      ),
    )
    // A pinned announcement comes first (design.md §14, 2026-11-08).
    .orderBy(
      sql`${announcements.pinnedAt} DESC NULLS LAST`,
      desc(announcements.publishedAt),
    )
    .limit(1);
  return { assessmentDays: days, latestAnnouncement: latest ?? null };
}

export async function firstName(
  ctx: Pick<ServerCtx, "db">,
  userId: string,
): Promise<string> {
  const [u] = await ctx.db
    .select({ name: users.displayName })
    .from(users)
    .where(eq(users.id, userId));
  return (u?.name ?? "").split(/\s+/)[0] ?? "";
}
