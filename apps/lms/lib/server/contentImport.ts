import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import {
  type Database,
  answerOptions,
  assessmentBlueprints,
  blueprintRules,
  briefCriteria,
  briefVariants,
  cohorts,
  contentApprovals,
  contentItems,
  curriculumComponents,
  glossaryTerms,
  modules,
  passkeyCredentials,
  practicalBriefs,
  qualifications,
  questionBanks,
  questionVersions,
  questions,
  reviewFlags,
  roleGrants,
  sectionComponents,
  sectionGlossaryTerms,
  sectionMediaScripts,
  sectionPoolQuestions,
  sectionQuestionPools,
  sections,
  users,
} from "db";
import { DEFAULT_TENANT_ID } from "db/tenancy";
import type { AccessContext, Requirement, StaffRole } from "@/lib/access";
import {
  type ParsedPackage,
  type QuestionData,
  type Traceability,
  type TraceDiff,
  computeTraceability,
  diffTraceability,
} from "@/lib/contentImport/parse";
import type { ImportProgress } from "@/lib/contentImport/steps";
import { type Finding, sha256 } from "@/lib/contentImport/text";
import { DEFAULT_AUDIO_LANGUAGE as PACKAGE_LANGUAGE } from "@/lib/audioLanguages";
import { writeAudit } from "./audit";
import { type ProcessedCover, coverKey, storeCover } from "./courseCover";
import { evidenceStore } from "./evidenceStore";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";

/**
 * Write a validated content package into the LMS (docs/lms/content-import.md).
 *
 * - Idempotent: everything is matched by the package's stable ids (external_ref)
 *   within the current tenant and course, so re-running updates and never
 *   duplicates. Package ids repeat between courses (every QCTO programme has a
 *   KM-01-S01-Q01): never match a question, brief or anything else across courses.
 * - Never bypasses approval (ADR-019): sections and questions import as draft.
 *   Approved content is never edited: a changed question becomes a new version,
 *   changed section text a new content item version, both waiting for approval.
 * - One transaction: a failure leaves the database unchanged.
 * - Audit: who, when, package hash and counts. Never question text or answers.
 */

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Ctx = Pick<ServerCtx, "db" | "ipHash" | "now">;

// SDP admins and super admins only (design.md §14, 2026-12-08: staff review
// courses but don't import them); publishing stays with the admin.
const IMPORTER: Requirement = { kind: "roles", anyOf: ["sdp_admin", "super_admin"], stepUp: true };

/**
 * A review flag's identity, so a re-import doesn't repeat it. Package ids (KM-01-S01,
 * M01-L01) repeat between courses, so the course's package id is part of it.
 */
export function flagFingerprint(tenant: string, targetType: string, courseRef: string, targetRef: string, source: string, note: string): string {
  return sha256([tenant, targetType, `${courseRef}/${targetRef}`, source, note].join("|"));
}

/** Thrown inside the transaction to roll a dry run back. Never escapes importPackage. */
class DryRunRollback extends Error {
  constructor(
    public readonly qualificationId: string,
    public readonly traceability: TraceDiff[],
  ) {
    super("dry run");
  }
}

export class ImportError extends Error {
  constructor(
    public readonly code: "invalid" | "actor",
    message: string,
  ) {
    super(message);
    this.name = "ImportError";
  }
}

/** The tenant the import writes to. Single tenant until the tenancy phase (packages/db/src/tenancy.ts). */
export function currentTenantId(): string {
  return DEFAULT_TENANT_ID;
}

export type EntityCount = { created: number; updated: number; unchanged: number };
const zero = (): EntityCount => ({ created: 0, updated: 0, unchanged: 0 });

/** The course the package matched before the import, if any (re-import = update). */
export type ExistingCourse = {
  qualificationId: string;
  title: string;
  status: "draft" | "active" | "archived";
  archived: boolean;
};

export type ImportResult = {
  qualificationId: string;
  /** True when nothing was saved (the check step). */
  dryRun: boolean;
  existing: ExistingCourse | null;
  counts: {
    qualification: EntityCount;
    modules: EntityCount;
    components: EntityCount;
    sections: EntityCount;
    sectionTexts: EntityCount & { newVersions: number };
    mediaScripts: EntityCount & { removed: number };
    glossaryTerms: EntityCount;
    glossaryLinks: number;
    questionBanks: EntityCount;
    questions: EntityCount & { newVersions: number };
    poolLinks: number;
    briefs: EntityCount;
    briefVariants: number;
    briefCriteria: number;
    /** Short courses: the final-exam blueprint and the open (self-enrol) cohort. */
    finalExam: EntityCount;
    openCohort: EntityCount;
    flagsCreated: number;
    flagsExisting: number;
    /** Items edited in the LMS that the import left alone (design.md §14, 2026-12-03). */
    keptLmsEdits: number;
    /** Of those, items the package also changed since it was last imported. */
    conflicts: number;
  };
  findings: Finding[];
  traceability: TraceDiff[];
};

const tenantIs = (col: AnyPgColumn, tenant: string): SQL => sql`coalesce(${col}, ${DEFAULT_TENANT_ID}::uuid) = ${tenant}::uuid`;

/** Compare the given keys; true when any differ (arrays compared by value). */
function differs<T extends Record<string, unknown>>(a: T, b: Partial<T>): boolean {
  return Object.entries(b).some(([k, v]) => JSON.stringify(a[k] ?? null) !== JSON.stringify(v ?? null));
}

/** Rows per INSERT (Postgres allows 65,535 parameters per statement). */
const CHUNK = 500;

async function insertAll<T extends PgTable>(tx: Tx, table: T, rows: T["$inferInsert"][]): Promise<void> {
  for (let i = 0; i < rows.length; i += CHUNK) await tx.insert(table).values(rows.slice(i, i + CHUNK));
}

/** Run collected writes one after another (one connection per transaction). */
async function runAll(writes: (() => Promise<unknown>)[]): Promise<void> {
  for (const w of writes) await w();
}

/** `col IN (...)`, false for an empty list. */
const inList = (col: AnyPgColumn, values: string[]): SQL => (values.length ? inArray(col, values) : sql`false`);

/** Approved "id|version" pairs for the given targets, in one query. */
async function approvedSet(tx: Tx, type: "question_version" | "content_item" | "practical_brief", ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await tx
    .select({ id: contentApprovals.targetId, version: contentApprovals.targetVersion })
    .from(contentApprovals)
    .where(and(eq(contentApprovals.targetType, type), inArray(contentApprovals.targetId, ids), eq(contentApprovals.outcome, "approved")));
  return new Set(rows.map((r) => `${r.id}|${r.version}`));
}

/**
 * Access context for the command-line importer: the user named by sign-in
 * email or user id, with their current role grants and passkeys (an SDP admin
 * with an active passkey). The email is only used for the lookup: it is never
 * printed or written to the audit log.
 */
export async function actorContextForCli(db: Database, emailOrId: string, now = new Date()): Promise<AccessContext> {
  const value = emailOrId.trim();
  const isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  if (!isId && !/^[^\s@]+@[^\s@]+$/.test(value)) throw new ImportError("actor", "--actor must be your sign-in email or your user id.");
  const [u] = await db
    .select({ id: users.id, status: users.status })
    .from(users)
    .where(isId ? eq(users.id, value) : sql`lower(${users.email}) = ${value.toLowerCase()}`);
  if (!u) throw new ImportError("actor", "No LMS account with that email or id.");
  const userId = u.id;
  const grants = await db
    .select({ role: roleGrants.role })
    .from(roleGrants)
    .where(and(eq(roleGrants.userId, userId), or(isNull(roleGrants.expiresAt), gt(roleGrants.expiresAt, now))));
  const [pk] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(passkeyCredentials)
    .where(and(eq(passkeyCredentials.userId, userId), isNull(passkeyCredentials.revokedAt)));
  return {
    userId: u.id,
    sessionId: "cli",
    status: u.status,
    setupComplete: u.status === "active",
    roles: new Set(grants.map((g) => g.role as StaffRole)),
    activePasskeys: pk?.n ?? 0,
  };
}

const optionKey = (o: { label: string; isCorrect?: boolean; correct?: boolean; pinnedPosition?: number | null; pinned?: number | null }) =>
  JSON.stringify([o.label, Boolean(o.isCorrect ?? o.correct), o.pinnedPosition ?? o.pinned ?? null]);

export async function importPackage(
  ctx: Ctx,
  actor: AccessContext | null,
  pkg: ParsedPackage,
  validation: Finding[],
  options: {
    dryRun?: boolean;
    /** Step-by-step progress for the Import a course page (design.md §14, 2026-12-05). */
    onProgress?: (p: ImportProgress) => void;
    /** The package's cover image, already checked and re-encoded (ADR-023). */
    cover?: ProcessedCover | null;
  } = {},
): Promise<ImportResult> {
  const progress = (p: ImportProgress) => options.onProgress?.(p);
  const a = await authorize(ctx, actor, IMPORTER, "content.import");
  if (validation.some((f) => f.level === "error")) {
    throw new ImportError("invalid", "The package has errors. Check it, fix the errors listed, then import.");
  }
  const dryRun = options.dryRun === true;
  /** A cover the import replaced: removed from storage once the import commits. */
  let staleCover: string | null = null;
  // Set inside the transaction callback (a cast keeps TS from narrowing it to null).
  let existing = null as ExistingCourse | null;
  const tenant = currentTenantId();
  const findings: Finding[] = [];
  const note = (level: Finding["level"], code: string, where: string, message: string) => findings.push({ level, code, where, message });
  const counts: ImportResult["counts"] = {
    qualification: zero(),
    modules: zero(),
    components: zero(),
    sections: zero(),
    sectionTexts: { ...zero(), newVersions: 0 },
    mediaScripts: { ...zero(), removed: 0 },
    glossaryTerms: zero(),
    glossaryLinks: 0,
    questionBanks: zero(),
    questions: { ...zero(), newVersions: 0 },
    poolLinks: 0,
    briefs: zero(),
    briefVariants: 0,
    briefCriteria: 0,
    finalExam: zero(),
    openCohort: zero(),
    flagsCreated: 0,
    flagsExisting: 0,
    keptLmsEdits: 0,
    conflicts: 0,
  };
  /**
   * An item edited in the LMS wins over the package (design.md §14, 2026-12-03):
   * the import leaves it alone and reports it; when the package also changed
   * since the last imported version, it is reported as a conflict.
   */
  const keepLmsEdit = (ref: string, what: string, packageChanged: boolean | null) => {
    counts.keptLmsEdits += 1;
    if (packageChanged === false) {
      note("info", "lms_edit", ref, `The ${what} was edited in the LMS, so the package was not applied. Update the package to match the LMS.`);
      return;
    }
    counts.conflicts += 1;
    note(
      "warning",
      "lms_conflict",
      ref,
      packageChanged
        ? `The ${what} was edited in the LMS and the package changed it too. The LMS version was kept: compare the two and update one of them.`
        : `The ${what} was edited in the LMS and it can't be told whether the package changed it since. The LMS version was kept: compare the two.`,
    );
  };
  const bump = (c: EntityCount, kind: keyof EntityCount) => (c[kind] += 1);

  progress({ step: "course", status: "running" });
  const run = ctx.db.transaction(async (tx) => {
    // ---- Qualification --------------------------------------------------------
    const q = pkg.qualification;
    const qFields = {
      kind: q.kind,
      title: q.title,
      curriculumCode: q.curriculumCode,
      saqaId: q.saqaId,
      nqfLevel: q.nqfLevel,
      skillsProgrammeId: q.skillsProgrammeId,
      credits: q.credits,
      durationDays: q.durationDays,
      fisaMaxHours: q.fisaMaxHours,
      fisaPassMarkPercent: q.fisaPassMarkPercent,
      externalRef: q.externalRef,
    };
    const [existingQ] = await tx
      .select()
      .from(qualifications)
      .where(
        and(
          tenantIs(qualifications.tenantId, tenant),
          q.curriculumCode
            ? or(eq(qualifications.externalRef, q.externalRef), eq(qualifications.curriculumCode, q.curriculumCode))
            : eq(qualifications.externalRef, q.externalRef),
        ),
      )
      .orderBy(sql`${qualifications.externalRef} IS NULL`)
      .limit(1);
    if (existingQ && existingQ.kind !== q.kind) {
      throw new ImportError(
        "invalid",
        existingQ.kind === "short_course"
          ? `${q.externalRef} matches a short course in the LMS (${existingQ.title}); a QCTO package can't update it.`
          : `${q.externalRef} matches a QCTO programme in the LMS (${existingQ.title}); a short-course package can't update it.`,
      );
    }
    if (existingQ) {
      existing = {
        qualificationId: existingQ.id,
        title: existingQ.title,
        status: existingQ.status,
        archived: existingQ.archivedAt !== null,
      };
    }
    let qid: string;
    if (!existingQ) {
      // A short course's card description comes from course.yaml at first import; after that it is the admin's.
      const [row] = await tx.insert(qualifications).values({ ...qFields, summary: q.summary, tenantId: tenant, status: "draft" }).returning({ id: qualifications.id });
      qid = row!.id;
      bump(counts.qualification, "created");
    } else {
      qid = existingQ.id;
      if (differs(existingQ, qFields)) {
        await tx.update(qualifications).set(qFields).where(eq(qualifications.id, qid));
        bump(counts.qualification, "updated");
      } else bump(counts.qualification, "unchanged");
    }

    // ---- Course page: overview, cover, price (ADR-023) ----------------------------
    // A field an SDP admin edited in the LMS is left alone (design.md §14,
    // 2026-12-06). Leaving overview.md or cover_image out keeps the current
    // value; leaving price_rand out means free.
    const page = pkg.coursePage;
    const pageFields: Partial<typeof qualifications.$inferInsert> = {};
    const keptPage = (what: string) =>
      note("info", "lms_edit", q.externalRef, `${what}: kept, changed in the LMS. Update the package to match the LMS.`);
    if (page.overview !== null && page.overview !== (existingQ?.overview ?? null)) {
      if (existingQ?.overviewEditedAt) keptPage("Overview");
      else pageFields.overview = page.overview;
    }
    // The subtitle travels with the overview: an LMS edit to either keeps both.
    if (page.subtitle !== null && page.subtitle !== (existingQ?.subtitle ?? null)) {
      if (existingQ?.overviewEditedAt) keptPage("Subtitle");
      else pageFields.subtitle = page.subtitle;
    }
    if (q.kind === "short_course" && page.priceCents !== (existingQ?.priceCents ?? null)) {
      if (existingQ?.priceEditedAt) keptPage("Price");
      else pageFields.priceCents = page.priceCents;
    }
    if (page.codingPartner !== null && page.codingPartner !== (existingQ?.codingPartner ?? false)) {
      if (existingQ?.codingPartnerEditedAt) keptPage("Coding partner");
      else pageFields.codingPartner = page.codingPartner;
    }
    if (page.cover && options.cover) {
      const key = coverKey(qid, options.cover.hash);
      if (key !== existingQ?.coverBlobKey || page.cover.alt !== existingQ?.coverAlt) {
        if (existingQ?.coverEditedAt) keptPage("Cover image");
        else {
          // Dry runs never write to storage. A rolled-back import can leave an
          // unused (content-addressed, tiny) image behind; it is never served.
          if (!dryRun) await storeCover(evidenceStore(), qid, options.cover);
          if (existingQ?.coverBlobKey && existingQ.coverBlobKey !== key) staleCover = existingQ.coverBlobKey;
          pageFields.coverBlobKey = key;
          pageFields.coverAlt = page.cover.alt;
        }
      }
    }
    if (Object.keys(pageFields).length > 0) {
      await tx.update(qualifications).set(pageFields).where(eq(qualifications.id, qid));
      if (existingQ && counts.qualification.unchanged > 0) {
        counts.qualification.unchanged -= 1;
        counts.qualification.updated += 1;
      }
    }

    // Batched (2026-12-05): every table's existing rows are read once, the same
    // per-item decisions are made in memory, and writes go out in bulk (ids are
    // made here so inserts need no round trip each). Inserts run before the
    // updates that may point at them.
    // ---- Modules -------------------------------------------------------------------
    const moduleIds = new Map<string, string>();
    const existingModules = await tx.select().from(modules).where(eq(modules.qualificationId, qid));
    const newModules: (typeof modules.$inferInsert)[] = [];
    const moduleUpdates: (() => Promise<unknown>)[] = [];
    for (const m of q.modules) {
      const fields = { externalRef: m.ref, type: m.type, title: m.title, credits: m.credits, sortOrder: m.sortOrder };
      const ex = existingModules.find((x) => x.code === m.code || x.externalRef === m.ref);
      if (!ex) {
        const id = randomUUID();
        newModules.push({ id, ...fields, code: m.code, qualificationId: qid, tenantId: tenant });
        moduleIds.set(m.ref, id);
        bump(counts.modules, "created");
      } else {
        moduleIds.set(m.ref, ex.id);
        if (differs(ex, fields)) {
          moduleUpdates.push(() => tx.update(modules).set(fields).where(eq(modules.id, ex.id)));
          bump(counts.modules, "updated");
        } else bump(counts.modules, "unchanged");
      }
    }
    await insertAll(tx, modules, newModules);
    await runAll(moduleUpdates);
    progress({ step: "course", status: "done", done: q.modules.length, total: q.modules.length });

    // ---- Curriculum components -------------------------------------------------
    progress({ step: "components", status: "running", done: 0, total: pkg.components.length });
    const existingComps = new Map(
      (await tx.select().from(curriculumComponents).where(and(eq(curriculumComponents.qualificationId, qid), tenantIs(curriculumComponents.tenantId, tenant)))).map((c) => [c.componentRef, c]),
    );
    const componentIds = new Map<string, string>();
    const newComps: (typeof curriculumComponents.$inferInsert)[] = [];
    const compUpdates: (() => Promise<unknown>)[] = [];
    for (const c of pkg.components) {
      const fields = {
        moduleRef: c.moduleRef,
        type: c.type,
        parentRef: c.parentRef,
        weightPercent: pkg.topicWeights.get(c.ref) ?? c.weightPercent,
        text: c.text,
        subItems: c.subItems,
        sourceRef: c.sourceRef,
        sortOrder: c.sortOrder,
      };
      const ex = existingComps.get(c.ref);
      if (!ex) {
        const id = randomUUID();
        newComps.push({ id, ...fields, componentRef: c.ref, qualificationId: qid, tenantId: tenant });
        componentIds.set(c.ref, id);
        bump(counts.components, "created");
      } else {
        componentIds.set(c.ref, ex.id);
        if (differs(ex, fields)) {
          compUpdates.push(() => tx.update(curriculumComponents).set(fields).where(eq(curriculumComponents.id, ex.id)));
          bump(counts.components, "updated");
        } else bump(counts.components, "unchanged");
      }
    }
    await insertAll(tx, curriculumComponents, newComps);
    await runAll(compUpdates);
    // Components already in the LMS that the package no longer lists still resolve.
    for (const [ref, c] of existingComps) if (!componentIds.has(ref)) componentIds.set(ref, c.id);
    progress({ step: "components", status: "done", done: pkg.components.length, total: pkg.components.length });

    // ---- Sections, section text, components, media scripts ---------------------------
    progress({ step: "sections", status: "running", done: 0, total: pkg.sections.length });
    const existingSections = new Map(
      (await tx
        .select()
        .from(sections)
        .where(and(inList(sections.moduleId, [...moduleIds.values()]), tenantIs(sections.tenantId, tenant)))).map((s) => [`${s.moduleId}|${s.externalRef}`, s]),
    );
    const sectionIds = new Map<string, string>();
    const newSections: (typeof sections.$inferInsert)[] = [];
    const sectionUpdates: (() => Promise<unknown>)[] = [];
    for (const s of pkg.sections) {
      const moduleId = moduleIds.get(s.moduleRef)!;
      const fields = {
        title: s.title,
        curriculumComponentRef: s.components[0] ?? s.ref,
        estimatedMinutes: s.estimatedMinutes,
        outcomes: s.outcomes,
        sourceRefs: s.sourceRefs,
        sortOrder: s.sortOrder,
      };
      const ex = existingSections.get(`${moduleId}|${s.ref}`);
      if (!ex) {
        const id = randomUUID();
        newSections.push({ id, ...fields, moduleId, externalRef: s.ref, tenantId: tenant });
        sectionIds.set(s.ref, id);
        bump(counts.sections, "created");
      } else {
        sectionIds.set(s.ref, ex.id);
        if (differs(ex, fields)) {
          sectionUpdates.push(() => tx.update(sections).set(fields).where(eq(sections.id, ex.id)));
          bump(counts.sections, "updated");
        } else bump(counts.sections, "unchanged");
      }
    }
    await insertAll(tx, sections, newSections);
    await runAll(sectionUpdates);
    const allSectionIds = [...sectionIds.values()];
    const oldSectionIds = pkg.sections.map((s) => sectionIds.get(s.ref)!).filter((id) => !newSections.some((n) => n.id === id));

    // Section ↔ component links are replaced as a whole.
    await tx.delete(sectionComponents).where(inList(sectionComponents.sectionId, allSectionIds));
    await insertAll(
      tx,
      sectionComponents,
      pkg.sections.flatMap((s) => s.components.map((ref, i) => ({ sectionId: sectionIds.get(s.ref)!, componentId: componentIds.get(ref)!, sortOrder: i, tenantId: tenant }))),
    );

    // Learner text: the newest text item at position 1, per section.
    const textRows = await tx
      .select()
      .from(contentItems)
      .where(and(inList(contentItems.sectionId, oldSectionIds), eq(contentItems.kind, "text"), eq(contentItems.sortOrder, 1)))
      .orderBy(desc(contentItems.version));
    const latestText = new Map<string, (typeof textRows)[number]>();
    const baseText = new Map<string, (typeof textRows)[number]>();
    for (const r of textRows) {
      if (!latestText.has(r.sectionId)) latestText.set(r.sectionId, r);
      if (!r.editedInLms && !baseText.has(r.sectionId)) baseText.set(r.sectionId, r);
    }
    const textApproved = await approvedSet(tx, "content_item", [...latestText.values()].map((r) => r.id));
    const newTexts: (typeof contentItems.$inferInsert)[] = [];
    const textUpdates: (() => Promise<unknown>)[] = [];
    for (const s of pkg.sections) {
      const sid = sectionIds.get(s.ref)!;
      const latest = latestText.get(sid);
      if (!latest) {
        newTexts.push({ sectionId: sid, kind: "text", title: s.title, body: s.body, sortOrder: 1, status: "draft" });
        bump(counts.sectionTexts, "created");
      } else if (latest.body === s.body && latest.title === s.title) {
        bump(counts.sectionTexts, "unchanged");
      } else if (latest.editedInLms) {
        const base = baseText.get(sid);
        keepLmsEdit(s.ref, "section text", base ? base.body !== s.body || base.title !== s.title : null);
        bump(counts.sectionTexts, "unchanged");
      } else if (latest.status === "draft" && !textApproved.has(`${latest.id}|${latest.version}`)) {
        textUpdates.push(() => tx.update(contentItems).set({ title: s.title, body: s.body }).where(eq(contentItems.id, latest.id)));
        bump(counts.sectionTexts, "updated");
      } else {
        newTexts.push({ sectionId: sid, kind: "text", title: s.title, body: s.body, sortOrder: 1, status: "draft", version: latest.version + 1 });
        counts.sectionTexts.newVersions += 1;
        note("info", "new_version", s.ref, `Section text changed since it was approved: version ${latest.version + 1} was created and waits for approval; version ${latest.version} stays as it is.`);
      }
    }
    await insertAll(tx, contentItems, newTexts);
    await runAll(textUpdates);

    // Audio scripts and video outlines.
    const existingScripts = new Map(
      (await tx
        .select()
        .from(sectionMediaScripts)
        .where(and(inList(sectionMediaScripts.sectionId, oldSectionIds), eq(sectionMediaScripts.language, PACKAGE_LANGUAGE)))).map((m) => [`${m.sectionId}|${m.kind}`, m]),
    );
    const newScripts: (typeof sectionMediaScripts.$inferInsert)[] = [];
    const scriptUpdates: (() => Promise<unknown>)[] = [];
    const scriptDeletes: string[] = [];
    for (const s of pkg.sections) {
      const sid = sectionIds.get(s.ref)!;
      for (const [kind, script] of [["audio", s.audioScript], ["video", s.videoOutline]] as const) {
        const mx = existingScripts.get(`${sid}|${kind}`);
        if (!script) {
          if (mx) {
            scriptDeletes.push(mx.id);
            counts.mediaScripts.removed += 1;
          }
        } else if (!mx) {
          newScripts.push({ sectionId: sid, kind, script, language: PACKAGE_LANGUAGE, tenantId: tenant });
          bump(counts.mediaScripts, "created");
        } else if (mx.script !== script) {
          scriptUpdates.push(() => tx.update(sectionMediaScripts).set({ script }).where(eq(sectionMediaScripts.id, mx.id)));
          bump(counts.mediaScripts, "updated");
        } else bump(counts.mediaScripts, "unchanged");
      }
    }
    if (scriptDeletes.length) await tx.delete(sectionMediaScripts).where(inList(sectionMediaScripts.id, scriptDeletes));
    await insertAll(tx, sectionMediaScripts, newScripts);
    await runAll(scriptUpdates);
    progress({ step: "sections", status: "done", done: pkg.sections.length, total: pkg.sections.length });

    // ---- Glossary ------------------------------------------------------------------------
    progress({ step: "glossary", status: "running", done: 0, total: pkg.glossary.length });
    const existingTerms = new Map(
      (await tx.select().from(glossaryTerms).where(and(eq(glossaryTerms.qualificationId, qid), tenantIs(glossaryTerms.tenantId, tenant)))).map((g) => [g.term.toLowerCase(), g]),
    );
    const termIds = new Map<string, string>();
    const newTerms: (typeof glossaryTerms.$inferInsert)[] = [];
    const termUpdates: (() => Promise<unknown>)[] = [];
    for (const g of pkg.glossary) {
      const fields = { term: g.term, definition: g.definition, firstSectionId: (g.firstSectionRef && sectionIds.get(g.firstSectionRef)) || null };
      const ex = existingTerms.get(g.term.toLowerCase());
      if (!ex) {
        const id = randomUUID();
        newTerms.push({ id, ...fields, qualificationId: qid, tenantId: tenant, status: "draft" });
        termIds.set(g.term.toLowerCase(), id);
        bump(counts.glossaryTerms, "created");
      } else {
        termIds.set(g.term.toLowerCase(), ex.id);
        if (differs(ex, fields)) {
          termUpdates.push(() => tx.update(glossaryTerms).set(fields).where(eq(glossaryTerms.id, ex.id)));
          bump(counts.glossaryTerms, "updated");
        } else bump(counts.glossaryTerms, "unchanged");
      }
    }
    await insertAll(tx, glossaryTerms, newTerms);
    await runAll(termUpdates);
    await tx.delete(sectionGlossaryTerms).where(inList(sectionGlossaryTerms.sectionId, allSectionIds));
    const glossaryLinks = pkg.sections.flatMap((s) => {
      const sid = sectionIds.get(s.ref)!;
      return [...new Set(s.glossaryTerms.map((t) => termIds.get(t.toLowerCase())).filter((x): x is string => Boolean(x)))].map((termId) => ({ sectionId: sid, termId, tenantId: tenant }));
    });
    await insertAll(tx, sectionGlossaryTerms, glossaryLinks);
    counts.glossaryLinks += glossaryLinks.length;
    progress({ step: "glossary", status: "done", done: pkg.glossary.length, total: pkg.glossary.length });

    // ---- Question banks and pools ------------------------------------------------------
    progress({ step: "questions", status: "running", done: 0, total: pkg.questions.length });
    const existingBanks = new Map(
      (await tx
        .select()
        .from(questionBanks)
        .where(and(inList(questionBanks.moduleId, [...moduleIds.values()]), tenantIs(questionBanks.tenantId, tenant)))).map((b) => [`${b.moduleId}|${b.externalRef}`, b]),
    );
    const bankIds = new Map<string, string>();
    const newBanks: (typeof questionBanks.$inferInsert)[] = [];
    const bankUpdates: (() => Promise<unknown>)[] = [];
    const ensureBank = (moduleId: string, externalRef: string, componentRef: string, title: string) => {
      const key = `${moduleId}|${externalRef}`;
      const known = bankIds.get(key);
      if (known) return known;
      const ex = existingBanks.get(key);
      let id: string;
      if (!ex) {
        id = randomUUID();
        newBanks.push({ id, moduleId, externalRef, curriculumComponentRef: componentRef, title, tenantId: tenant });
        bump(counts.questionBanks, "created");
      } else {
        id = ex.id;
        if (differs(ex, { curriculumComponentRef: componentRef, title })) {
          bankUpdates.push(() => tx.update(questionBanks).set({ curriculumComponentRef: componentRef, title }).where(eq(questionBanks.id, ex.id)));
          bump(counts.questionBanks, "updated");
        } else bump(counts.questionBanks, "unchanged");
      }
      bankIds.set(key, id);
      return id;
    };
    const componentModule = new Map(pkg.components.map((c) => [c.ref, c.moduleRef]));
    const sectionByRef = new Map(pkg.sections.map((s) => [s.ref, s]));
    const poolIds = new Map(
      (await tx.select({ id: sectionQuestionPools.id, sectionId: sectionQuestionPools.sectionId }).from(sectionQuestionPools).where(inList(sectionQuestionPools.sectionId, oldSectionIds))).map((p) => [p.sectionId, p.id]),
    );
    const newPools: (typeof sectionQuestionPools.$inferInsert)[] = [];
    const ensurePool = (sectionId: string) => {
      const known = poolIds.get(sectionId);
      if (known) return known;
      const id = randomUUID();
      newPools.push({ id, sectionId, minPoolSize: 3 });
      poolIds.set(sectionId, id);
      return id;
    };

    // ---- Questions -----------------------------------------------------------------------
    const versionContent = (x: QuestionData) => ({
      type: x.type,
      stem: x.stem,
      feedback: x.explanation,
      difficulty: x.difficulty,
      cognitiveLevel: x.cognitiveLevel,
      sourceRef: x.sourceRef,
    });
    const optionRows = (versionId: string, x: QuestionData) =>
      x.options.map((o, i) => ({ questionVersionId: versionId, label: o.label, isCorrect: o.correct, pinnedPosition: o.pinned, authorOrder: i + 1 }));

    const existingQuestions = new Map(
      (await tx
        .select()
        .from(questions)
        .where(and(tenantIs(questions.tenantId, tenant), eq(questions.qualificationId, qid), inList(questions.externalRef, pkg.questions.map((x) => x.ref))))).map((r) => [r.externalRef!, r]),
    );
    const versionRows = await tx
      .select()
      .from(questionVersions)
      .where(inList(questionVersions.questionId, [...existingQuestions.values()].map((r) => r.id)))
      .orderBy(desc(questionVersions.versionNo));
    const latestVersion = new Map<string, (typeof versionRows)[number]>();
    const baseVersion = new Map<string, (typeof versionRows)[number]>();
    for (const v of versionRows) {
      if (!latestVersion.has(v.questionId)) latestVersion.set(v.questionId, v);
      if (!v.editedInLms && !baseVersion.has(v.questionId)) baseVersion.set(v.questionId, v);
    }
    const optionVersionIds = [...new Set([...latestVersion.values(), ...baseVersion.values()].map((v) => v.id))];
    const optionsByVersion = new Map<string, (typeof answerOptions.$inferSelect)[]>();
    for (const o of await tx.select().from(answerOptions).where(inList(answerOptions.questionVersionId, optionVersionIds)).orderBy(asc(answerOptions.authorOrder))) {
      optionsByVersion.set(o.questionVersionId, [...(optionsByVersion.get(o.questionVersionId) ?? []), o]);
    }
    const versionApproved = await approvedSet(tx, "question_version", [...latestVersion.values()].map((v) => v.id));

    const newQuestions: (typeof questions.$inferInsert)[] = [];
    const newVersions: (typeof questionVersions.$inferInsert)[] = [];
    const newOptions: (typeof answerOptions.$inferInsert)[] = [];
    const questionUpdates: (() => Promise<unknown>)[] = [];
    const versionUpdates: (() => Promise<unknown>)[] = [];
    const replacedOptionVersions: string[] = [];
    const currentVersion: [questionId: string, versionId: string][] = [];
    const poolLinks: { poolId: string; questionId: string }[] = [];
    const questionIdsByRef = new Map<string, string>();

    for (const x of pkg.questions) {
      const section = sectionByRef.get(x.sectionRef);
      const sectionId = section ? sectionIds.get(section.ref)! : null;
      const bankId =
        x.kind === "check"
          ? ensureBank(moduleIds.get(section!.moduleRef)!, `checks:${section!.ref}`, section!.components[0] ?? x.componentRef, `Section check: ${section!.ref}`)
          : ensureBank(moduleIds.get(componentModule.get(x.componentRef)!)!, `bank:${x.componentRef}`, x.componentRef, `Question bank: ${x.componentRef}`);
      const meta = { bankId, curriculumComponentRef: x.componentRef, sectionId };
      const ex = existingQuestions.get(x.ref);
      let questionId: string;
      if (!ex) {
        questionId = randomUUID();
        const versionId = randomUUID();
        newQuestions.push({ id: questionId, ...meta, qualificationId: qid, externalRef: x.ref, status: "draft", tenantId: tenant });
        newVersions.push({ id: versionId, questionId, versionNo: 1, maxMarks: 1, ...versionContent(x) });
        newOptions.push(...optionRows(versionId, x));
        currentVersion.push([questionId, versionId]);
        bump(counts.questions, "created");
      } else {
        questionId = ex.id;
        if (ex.status === "retired") {
          note("warning", "retired", x.ref, "The question is retired in the LMS; the package version was not imported.");
          bump(counts.questions, "unchanged");
        } else {
          const metaChanged = differs(ex, meta);
          if (metaChanged) questionUpdates.push(() => tx.update(questions).set(meta).where(eq(questions.id, ex.id)));
          const latest = latestVersion.get(questionId);
          const opts = latest ? (optionsByVersion.get(latest.id) ?? []) : [];
          const same =
            latest &&
            !differs(latest, versionContent(x)) &&
            opts.map(optionKey).join("\n") === x.options.map(optionKey).join("\n");
          if (same) {
            bump(counts.questions, metaChanged ? "updated" : "unchanged");
          } else if (latest?.editedInLms) {
            const base = baseVersion.get(questionId);
            const changed = base
              ? differs(base, versionContent(x)) || (optionsByVersion.get(base.id) ?? []).map(optionKey).join("\n") !== x.options.map(optionKey).join("\n")
              : null;
            keepLmsEdit(x.ref, "question", changed);
            bump(counts.questions, metaChanged ? "updated" : "unchanged");
          } else if (latest && !latest.firstServedAt && !versionApproved.has(`${latest.id}|${latest.versionNo}`)) {
            versionUpdates.push(() => tx.update(questionVersions).set(versionContent(x)).where(eq(questionVersions.id, latest.id)));
            replacedOptionVersions.push(latest.id);
            newOptions.push(...optionRows(latest.id, x));
            bump(counts.questions, "updated");
          } else {
            const versionNo = (latest?.versionNo ?? 0) + 1;
            const versionId = randomUUID();
            newVersions.push({ id: versionId, questionId, versionNo, maxMarks: 1, ...versionContent(x) });
            newOptions.push(...optionRows(versionId, x));
            // A draft question shows its newest version; an active one keeps its approved version until this is approved.
            if (ex.status === "draft") currentVersion.push([questionId, versionId]);
            counts.questions.newVersions += 1;
            note("info", "new_version", x.ref, `Changed since it was approved or served: version ${versionNo} was created and waits for approval.`);
          }
        }
      }
      questionIdsByRef.set(x.ref, questionId);
      if (x.kind === "check" && sectionId) poolLinks.push({ poolId: ensurePool(sectionId), questionId });
    }

    // Parents first: banks and pools, then questions, versions, options.
    await insertAll(tx, questionBanks, newBanks);
    await runAll(bankUpdates);
    await insertAll(tx, sectionQuestionPools, newPools);
    await insertAll(tx, questions, newQuestions);
    await runAll(questionUpdates);
    await runAll(versionUpdates);
    if (replacedOptionVersions.length) await tx.delete(answerOptions).where(inList(answerOptions.questionVersionId, replacedOptionVersions));
    await insertAll(tx, questionVersions, newVersions);
    progress({ step: "questions", status: "running", done: Math.round(pkg.questions.length / 2), total: pkg.questions.length });
    await insertAll(tx, answerOptions, newOptions);
    for (let i = 0; i < currentVersion.length; i += CHUNK) {
      const rows = currentVersion.slice(i, i + CHUNK).map(([q2, v]) => sql`(${q2}::uuid, ${v}::uuid)`);
      await tx.execute(sql`UPDATE questions SET current_version_id = v.vid FROM (VALUES ${sql.join(rows, sql`, `)}) AS v(id, vid) WHERE questions.id = v.id`);
    }
    for (let i = 0; i < poolLinks.length; i += CHUNK) {
      const added = await tx.insert(sectionPoolQuestions).values(poolLinks.slice(i, i + CHUNK)).onConflictDoNothing().returning({ q: sectionPoolQuestions.questionId });
      counts.poolLinks += added.length;
    }
    progress({ step: "questions", status: "done", done: pkg.questions.length, total: pkg.questions.length });

    // ---- Final exam and open cohort (short courses, ADR-022) ---------------------------
    if (pkg.finalExam) {
      const fe = pkg.finalExam;
      progress({ step: "exam", status: "running" });
      const lastModule = q.modules.at(-1)!;
      const examModuleId = moduleIds.get(lastModule.ref)!;
      const fields = {
        moduleId: examModuleId,
        title: "Final exam",
        maxAttempts: fe.maxAttempts,
        timeLimitMinutes: fe.timeLimitMinutes,
        passMarkPercent: fe.passMarkPercent,
        inPersonOnly: false,
        showAnswers: false,
      };
      const wantRules = fe.rules.map((r) => ({
        bankId: bankIds.get(`${moduleIds.get(r.moduleRef)!}|bank:${r.moduleRef}`)!,
        curriculumComponentRef: r.moduleRef,
        questionCount: r.count,
      }));
      const [ex] = await tx
        .select()
        .from(assessmentBlueprints)
        .where(and(inList(assessmentBlueprints.moduleId, [...moduleIds.values()]), sql`${assessmentBlueprints.kind}::text = 'final'`))
        .limit(1);
      const ruleKey = (rs: { bankId: string; questionCount: number }[]) =>
        JSON.stringify([...rs].map((r) => [r.bankId, r.questionCount]).sort());
      if (!ex) {
        const [bp] = await tx.insert(assessmentBlueprints).values({ ...fields, kind: "final" }).returning({ id: assessmentBlueprints.id });
        await insertAll(tx, blueprintRules, wantRules.map((r) => ({ ...r, blueprintId: bp!.id })));
        bump(counts.finalExam, "created");
      } else {
        const haveRules = await tx.select().from(blueprintRules).where(eq(blueprintRules.blueprintId, ex.id));
        const same = !differs(ex, fields) && ruleKey(haveRules) === ruleKey(wantRules);
        if (same) bump(counts.finalExam, "unchanged");
        else if (ex.status === "published") {
          note("warning", "exam_frozen", "course.yaml final_exam", "The final exam is published in the LMS and its settings or question split differ from the package. It was not changed: published exams keep their rules so every learner sits the same paper.");
          bump(counts.finalExam, "unchanged");
        } else {
          await tx.update(assessmentBlueprints).set(fields).where(eq(assessmentBlueprints.id, ex.id));
          await tx.delete(blueprintRules).where(eq(blueprintRules.blueprintId, ex.id));
          await insertAll(tx, blueprintRules, wantRules.map((r) => ({ ...r, blueprintId: ex.id })));
          bump(counts.finalExam, "updated");
        }
      }
      const [open] = await tx
        .select({ id: cohorts.id })
        .from(cohorts)
        .where(and(eq(cohorts.qualificationId, qid), eq(cohorts.openEnrolment, true)));
      if (open) bump(counts.openCohort, "unchanged");
      else {
        await tx.insert(cohorts).values({
          qualificationId: qid,
          name: "Open enrolment",
          startsOn: ctx.now().toISOString().slice(0, 10),
          openEnrolment: true,
        });
        bump(counts.openCohort, "created");
      }
      progress({ step: "exam", status: "done", done: 1, total: 1 });
    }

    // ---- Practical briefs and rubrics --------------------------------------------------
    progress({ step: "briefs", status: "running", done: 0, total: pkg.briefs.length });
    const existingBriefs = new Map(
      (await tx
        .select()
        .from(practicalBriefs)
        .where(and(tenantIs(practicalBriefs.tenantId, tenant), eq(practicalBriefs.qualificationId, qid), inList(practicalBriefs.externalRef, pkg.briefs.map((b) => b.ref))))).map((b) => [b.externalRef!, b]),
    );
    const oldBriefIds = [...existingBriefs.values()].map((b) => b.id);
    const criteriaByBrief = new Map<string, (typeof briefCriteria.$inferSelect)[]>();
    for (const c of await tx.select().from(briefCriteria).where(inList(briefCriteria.briefId, oldBriefIds)).orderBy(asc(briefCriteria.sortOrder))) {
      criteriaByBrief.set(c.briefId, [...(criteriaByBrief.get(c.briefId) ?? []), c]);
    }
    const variantsByBrief = new Map<string, (typeof briefVariants.$inferSelect)[]>();
    for (const v of await tx.select().from(briefVariants).where(inList(briefVariants.briefId, oldBriefIds)).orderBy(asc(briefVariants.label))) {
      variantsByBrief.set(v.briefId, [...(variantsByBrief.get(v.briefId) ?? []), v]);
    }
    const briefApproved = await approvedSet(tx, "practical_brief", oldBriefIds);
    const briefIds = new Map<string, string>();
    for (const b of pkg.briefs) {
      const moduleId = moduleIds.get(b.moduleRef)!;
      const fields = {
        moduleId,
        curriculumComponentRef: b.skillRef,
        title: b.title,
        instructions: b.instructions,
        assessmentCriteria: b.criteria.map((c) => `${c.code} ${c.label}`).join(". "),
        markingGuide: b.markingGuide,
      };
      const wantVariants = b.variants.map((v) => ({ label: v.label, variantInstructions: v.title ? `${v.title}\n\n${v.instructions}` : v.instructions }));
      const wantCriteria = b.criteria.map((c, i) => ({ code: c.code, label: c.label, guidance: c.guidance || null, sortOrder: i + 1 }));
      const importHash = sha256(JSON.stringify([fields, wantVariants, wantCriteria]));
      const ex = existingBriefs.get(b.ref);
      let bid: string;
      if (!ex) {
        const [row] = await tx.insert(practicalBriefs).values({ ...fields, qualificationId: qid, externalRef: b.ref, tenantId: tenant, status: "draft", importHash }).returning({ id: practicalBriefs.id });
        bid = row!.id;
        await tx.insert(briefCriteria).values(wantCriteria.map((c) => ({ ...c, briefId: bid, tenantId: tenant })));
        await tx.insert(briefVariants).values(wantVariants.map((v) => ({ ...v, briefId: bid, status: "active" as const })));
        counts.briefCriteria += wantCriteria.length;
        counts.briefVariants += wantVariants.length;
        bump(counts.briefs, "created");
      } else {
        bid = ex.id;
        const haveCriteria = criteriaByBrief.get(bid) ?? [];
        const haveVariants = variantsByBrief.get(bid) ?? [];
        const criteriaSame = JSON.stringify(haveCriteria.map((c) => [c.code, c.label, c.guidance, c.sortOrder])) === JSON.stringify(wantCriteria.map((c) => [c.code, c.label, c.guidance, c.sortOrder]));
        const variantsSame = JSON.stringify(haveVariants.map((v) => [v.label, v.variantInstructions])) === JSON.stringify([...wantVariants].sort((x, y) => x.label.localeCompare(y.label)).map((v) => [v.label, v.variantInstructions]));
        const fieldsSame = !differs(ex, fields);
        if (fieldsSame && criteriaSame && variantsSame) {
          if (ex.importHash !== importHash) await tx.update(practicalBriefs).set({ importHash }).where(eq(practicalBriefs.id, bid));
          bump(counts.briefs, "unchanged");
        } else if (ex.editedInLmsAt) {
          keepLmsEdit(b.ref, "practical brief", ex.importHash ? ex.importHash !== importHash : null);
          bump(counts.briefs, "unchanged");
        } else if (ex.status === "published" || briefApproved.has(`${bid}|1`)) {
          note("warning", "brief_frozen", b.ref, "The brief is approved or published in the LMS and differs from the package. It was not changed: approved briefs are frozen. Create a new brief for the changed version.");
          bump(counts.briefs, "unchanged");
        } else {
          await tx.update(practicalBriefs).set({ ...fields, importHash }).where(eq(practicalBriefs.id, bid));
          if (!criteriaSame) {
            await tx.delete(briefCriteria).where(eq(briefCriteria.briefId, bid));
            await tx.insert(briefCriteria).values(wantCriteria.map((c) => ({ ...c, briefId: bid, tenantId: tenant })));
            counts.briefCriteria += wantCriteria.length;
          }
          if (!variantsSame) {
            await tx.delete(briefVariants).where(eq(briefVariants.briefId, bid));
            await tx.insert(briefVariants).values(wantVariants.map((v) => ({ ...v, briefId: bid, status: "active" as const })));
            counts.briefVariants += wantVariants.length;
          }
          bump(counts.briefs, "updated");
        }
      }
      briefIds.set(b.ref, bid);
    }
    progress({ step: "briefs", status: "done", done: pkg.briefs.length, total: pkg.briefs.length });

    // ---- Review flags ----------------------------------------------------------------------
    progress({ step: "flags", status: "running", done: 0, total: pkg.flags.length });
    const resolveTarget = (type: string, ref: string): string | undefined => {
      if (type === "section") return sectionIds.get(ref);
      if (type === "question") return questionIdsByRef.get(ref);
      if (type === "practical_brief") return briefIds.get(ref);
      if (type === "module") return moduleIds.get(ref);
      if (type === "qualification") return qid;
      return undefined;
    };
    const flagRows: (typeof reviewFlags.$inferInsert)[] = [];
    for (const f of pkg.flags) {
      const targetId = resolveTarget(f.targetType, f.targetRef);
      if (!targetId) {
        note("warning", "flag_target", f.sourceRef, `No ${f.targetType} ${f.targetRef} to attach the review flag to.`);
        continue;
      }
      const fingerprint = flagFingerprint(tenant, f.targetType, q.externalRef, f.targetRef, f.source, f.note);
      flagRows.push({ tenantId: tenant, targetType: f.targetType, targetId, source: f.source, sourceRef: f.sourceRef, note: f.note, fingerprint });
    }
    for (let i = 0; i < flagRows.length; i += CHUNK) {
      const chunk = flagRows.slice(i, i + CHUNK);
      const inserted = await tx.insert(reviewFlags).values(chunk).onConflictDoNothing().returning({ id: reviewFlags.id });
      counts.flagsCreated += inserted.length;
      counts.flagsExisting += chunk.length - inserted.length;
    }
    progress({ step: "flags", status: "done", done: pkg.flags.length, total: pkg.flags.length });
    progress({ step: "finish", status: "running" });

    if (dryRun) {
      // Measure what the import would do, then undo all of it.
      const trace = pkg.matrix ? diffTraceability(await traceabilityFromDb(tx, qid, pkg), pkg.matrix) : [];
      throw new DryRunRollback(qid, trace);
    }
    return qid;
  });

  let qualificationId: string;
  try {
    qualificationId = await run;
  } catch (e) {
    if (!(e instanceof DryRunRollback)) throw e;
    progress({ step: "finish", status: "done" });
    // A new course has no id yet: the rolled-back one is never shown or used.
    return {
      qualificationId: existing?.qualificationId ?? "",
      dryRun: true,
      existing,
      counts,
      findings,
      traceability: e.traceability,
    };
  }

  if (staleCover) await evidenceStore().remove(staleCover).catch(() => undefined);

  // ---- Traceability from what is now in the database ---------------------------------------
  const traceability = pkg.matrix ? diffTraceability(await traceabilityFromDb(ctx.db, qualificationId, pkg), pkg.matrix) : [];

  await writeAudit(ctx, {
    action: "content.import.completed",
    actorId: a.userId,
    entityType: "qualification",
    entityId: qualificationId,
    after: {
      tenantId: tenant,
      packageHash: pkg.hash,
      counts,
      validation: {
        errors: validation.filter((f) => f.level === "error").length,
        warnings: validation.filter((f) => f.level === "warning").length,
      },
      traceabilityDifferences: traceability.length,
    },
  });
  progress({ step: "finish", status: "done" });
  return { qualificationId, dryRun: false, existing, counts, findings, traceability };
}

/**
 * Recompute component coverage from the imported rows: sections through
 * section_components, questions through their component (section-check banks
 * are "checks:*"), briefs through their skill and the components the package
 * lists for them (the LMS stores a brief's skill only).
 */
export async function traceabilityFromDb(db: Database | Tx, qualificationId: string, pkg: Pick<ParsedPackage, "briefs">): Promise<Traceability> {
  const comps = await db
    .select({ ref: curriculumComponents.componentRef, parentRef: curriculumComponents.parentRef })
    .from(curriculumComponents)
    .where(eq(curriculumComponents.qualificationId, qualificationId));
  const secRows = await db
    .select({ section: sections.externalRef, component: curriculumComponents.componentRef })
    .from(sectionComponents)
    .innerJoin(sections, eq(sections.id, sectionComponents.sectionId))
    .innerJoin(curriculumComponents, eq(curriculumComponents.id, sectionComponents.componentId))
    .where(eq(curriculumComponents.qualificationId, qualificationId));
  const bySection = new Map<string, string[]>();
  for (const r of secRows) if (r.section) bySection.set(r.section, [...(bySection.get(r.section) ?? []), r.component]);
  const qRows = await db
    .select({ ref: questions.externalRef, component: questions.curriculumComponentRef, bank: questionBanks.externalRef })
    .from(questions)
    .innerJoin(questionBanks, eq(questionBanks.id, questions.bankId))
    .innerJoin(modules, eq(modules.id, questionBanks.moduleId))
    .where(and(eq(modules.qualificationId, qualificationId), sql`${questions.status} <> 'retired'`));
  const bRows = await db
    .select({ ref: practicalBriefs.externalRef, skill: practicalBriefs.curriculumComponentRef })
    .from(practicalBriefs)
    .innerJoin(modules, eq(modules.id, practicalBriefs.moduleId))
    .where(eq(modules.qualificationId, qualificationId));
  return computeTraceability({
    components: comps,
    sections: [...bySection.entries()].map(([ref, components]) => ({ ref, components })),
    questions: qRows
      .filter((r) => r.ref && r.component)
      .map((r) => ({ ref: r.ref!, componentRef: r.component!, kind: r.bank?.startsWith("checks:") ? ("check" as const) : ("bank" as const) })),
    briefs: bRows
      .filter((r) => r.ref)
      .map((r) => ({ ref: r.ref!, skillRef: r.skill, components: pkg.briefs.find((b) => b.ref === r.ref)?.components ?? [] })),
  });
}
