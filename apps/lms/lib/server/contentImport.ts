import { and, asc, desc, eq, gt, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import {
  type Database,
  answerOptions,
  briefCriteria,
  briefVariants,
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
import { type Finding, sha256 } from "@/lib/contentImport/text";
import { DEFAULT_AUDIO_LANGUAGE as PACKAGE_LANGUAGE } from "@/lib/audioLanguages";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";

/**
 * Write a validated content package into the LMS (docs/lms/content-import.md).
 *
 * - Idempotent: everything is matched by the package's stable ids (external_ref)
 *   within the current tenant, so re-running updates and never duplicates.
 * - Never bypasses approval (ADR-019): sections and questions import as draft.
 *   Approved content is never edited: a changed question becomes a new version,
 *   changed section text a new content item version, both waiting for approval.
 * - One transaction: a failure leaves the database unchanged.
 * - Audit: who, when, package hash and counts. Never question text or answers.
 */

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Ctx = Pick<ServerCtx, "db" | "ipHash" | "now">;

// SDP admins and assessors (design.md §14, 2026-12-03); publishing stays with the admin.
const IMPORTER: Requirement = { kind: "roles", anyOf: ["sdp_admin", "assessor"], stepUp: true };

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

async function hasApproval(tx: Tx, type: "question_version" | "content_item" | "practical_brief", id: string, version: number) {
  const [row] = await tx
    .select({ id: contentApprovals.id })
    .from(contentApprovals)
    .where(and(eq(contentApprovals.targetType, type), eq(contentApprovals.targetId, id), eq(contentApprovals.targetVersion, version), eq(contentApprovals.outcome, "approved")))
    .limit(1);
  return Boolean(row);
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
  options: { dryRun?: boolean } = {},
): Promise<ImportResult> {
  const a = await authorize(ctx, actor, IMPORTER, "content.import");
  if (validation.some((f) => f.level === "error")) {
    throw new ImportError("invalid", "The package has errors. Check it, fix the errors listed, then import.");
  }
  const dryRun = options.dryRun === true;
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

  const run = ctx.db.transaction(async (tx) => {
    // ---- Qualification --------------------------------------------------------
    const q = pkg.qualification;
    const qFields = {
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
      .where(and(tenantIs(qualifications.tenantId, tenant), or(eq(qualifications.externalRef, q.externalRef), eq(qualifications.curriculumCode, q.curriculumCode))))
      .orderBy(sql`${qualifications.externalRef} IS NULL`)
      .limit(1);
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
      const [row] = await tx.insert(qualifications).values({ ...qFields, tenantId: tenant, status: "draft" }).returning({ id: qualifications.id });
      qid = row!.id;
      bump(counts.qualification, "created");
    } else {
      qid = existingQ.id;
      if (differs(existingQ, qFields)) {
        await tx.update(qualifications).set(qFields).where(eq(qualifications.id, qid));
        bump(counts.qualification, "updated");
      } else bump(counts.qualification, "unchanged");
    }

    // ---- Modules -------------------------------------------------------------------
    const moduleIds = new Map<string, string>();
    const existingModules = await tx.select().from(modules).where(eq(modules.qualificationId, qid));
    for (const m of q.modules) {
      const fields = { externalRef: m.ref, type: m.type, title: m.title, credits: m.credits, sortOrder: m.sortOrder };
      const ex = existingModules.find((x) => x.code === m.code || x.externalRef === m.ref);
      if (!ex) {
        const [row] = await tx.insert(modules).values({ ...fields, code: m.code, qualificationId: qid, tenantId: tenant }).returning({ id: modules.id });
        moduleIds.set(m.ref, row!.id);
        bump(counts.modules, "created");
      } else {
        moduleIds.set(m.ref, ex.id);
        if (differs(ex, fields)) {
          await tx.update(modules).set(fields).where(eq(modules.id, ex.id));
          bump(counts.modules, "updated");
        } else bump(counts.modules, "unchanged");
      }
    }

    // ---- Curriculum components -------------------------------------------------
    const existingComps = new Map(
      (await tx.select().from(curriculumComponents).where(and(eq(curriculumComponents.qualificationId, qid), tenantIs(curriculumComponents.tenantId, tenant)))).map((c) => [c.componentRef, c]),
    );
    const toInsert: (typeof curriculumComponents.$inferInsert)[] = [];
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
        toInsert.push({ ...fields, componentRef: c.ref, qualificationId: qid, tenantId: tenant });
        bump(counts.components, "created");
      } else if (differs(ex, fields)) {
        await tx.update(curriculumComponents).set(fields).where(eq(curriculumComponents.id, ex.id));
        bump(counts.components, "updated");
      } else bump(counts.components, "unchanged");
    }
    for (let i = 0; i < toInsert.length; i += 200) await tx.insert(curriculumComponents).values(toInsert.slice(i, i + 200));
    const componentIds = new Map(
      (await tx.select({ id: curriculumComponents.id, ref: curriculumComponents.componentRef }).from(curriculumComponents).where(eq(curriculumComponents.qualificationId, qid))).map((c) => [c.ref, c.id]),
    );

    // ---- Sections, section text, components, media scripts ---------------------------
    const sectionIds = new Map<string, string>();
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
      const [ex] = await tx.select().from(sections).where(and(eq(sections.moduleId, moduleId), eq(sections.externalRef, s.ref), tenantIs(sections.tenantId, tenant)));
      let sid: string;
      if (!ex) {
        const [row] = await tx.insert(sections).values({ ...fields, moduleId, externalRef: s.ref, tenantId: tenant }).returning({ id: sections.id });
        sid = row!.id;
        bump(counts.sections, "created");
      } else {
        sid = ex.id;
        if (differs(ex, fields)) {
          await tx.update(sections).set(fields).where(eq(sections.id, sid));
          bump(counts.sections, "updated");
        } else bump(counts.sections, "unchanged");
      }
      sectionIds.set(s.ref, sid);

      await tx.delete(sectionComponents).where(eq(sectionComponents.sectionId, sid));
      const links = s.components.map((ref, i) => ({ sectionId: sid, componentId: componentIds.get(ref)!, sortOrder: i, tenantId: tenant }));
      if (links.length) await tx.insert(sectionComponents).values(links);

      // Learner text: the newest text item at position 1.
      const [latest] = await tx
        .select()
        .from(contentItems)
        .where(and(eq(contentItems.sectionId, sid), eq(contentItems.kind, "text"), eq(contentItems.sortOrder, 1)))
        .orderBy(desc(contentItems.version))
        .limit(1);
      if (!latest) {
        await tx.insert(contentItems).values({ sectionId: sid, kind: "text", title: s.title, body: s.body, sortOrder: 1, status: "draft" });
        bump(counts.sectionTexts, "created");
      } else if (latest.body === s.body && latest.title === s.title) {
        bump(counts.sectionTexts, "unchanged");
      } else if (latest.editedInLms) {
        const [base] = await tx
          .select({ title: contentItems.title, body: contentItems.body })
          .from(contentItems)
          .where(and(eq(contentItems.sectionId, sid), eq(contentItems.kind, "text"), eq(contentItems.sortOrder, 1), eq(contentItems.editedInLms, false)))
          .orderBy(desc(contentItems.version))
          .limit(1);
        keepLmsEdit(s.ref, "section text", base ? base.body !== s.body || base.title !== s.title : null);
        bump(counts.sectionTexts, "unchanged");
      } else if (latest.status === "draft" && !(await hasApproval(tx, "content_item", latest.id, latest.version))) {
        await tx.update(contentItems).set({ title: s.title, body: s.body }).where(eq(contentItems.id, latest.id));
        bump(counts.sectionTexts, "updated");
      } else {
        await tx.insert(contentItems).values({ sectionId: sid, kind: "text", title: s.title, body: s.body, sortOrder: 1, status: "draft", version: latest.version + 1 });
        counts.sectionTexts.newVersions += 1;
        note("info", "new_version", s.ref, `Section text changed since it was approved: version ${latest.version + 1} was created and waits for approval; version ${latest.version} stays as it is.`);
      }

      for (const [kind, script] of [["audio", s.audioScript], ["video", s.videoOutline]] as const) {
        const [mx] = await tx.select().from(sectionMediaScripts).where(and(eq(sectionMediaScripts.sectionId, sid), eq(sectionMediaScripts.kind, kind), eq(sectionMediaScripts.language, PACKAGE_LANGUAGE)));
        if (!script) {
          if (mx) {
            await tx.delete(sectionMediaScripts).where(eq(sectionMediaScripts.id, mx.id));
            counts.mediaScripts.removed += 1;
          }
        } else if (!mx) {
          await tx.insert(sectionMediaScripts).values({ sectionId: sid, kind, script, language: PACKAGE_LANGUAGE, tenantId: tenant });
          bump(counts.mediaScripts, "created");
        } else if (mx.script !== script) {
          await tx.update(sectionMediaScripts).set({ script }).where(eq(sectionMediaScripts.id, mx.id));
          bump(counts.mediaScripts, "updated");
        } else bump(counts.mediaScripts, "unchanged");
      }
    }

    // ---- Glossary ------------------------------------------------------------------------
    const existingTerms = new Map(
      (await tx.select().from(glossaryTerms).where(and(eq(glossaryTerms.qualificationId, qid), tenantIs(glossaryTerms.tenantId, tenant)))).map((g) => [g.term.toLowerCase(), g]),
    );
    const termIds = new Map<string, string>();
    for (const g of pkg.glossary) {
      const fields = { term: g.term, definition: g.definition, firstSectionId: (g.firstSectionRef && sectionIds.get(g.firstSectionRef)) || null };
      const ex = existingTerms.get(g.term.toLowerCase());
      if (!ex) {
        const [row] = await tx.insert(glossaryTerms).values({ ...fields, qualificationId: qid, tenantId: tenant, status: "draft" }).returning({ id: glossaryTerms.id });
        termIds.set(g.term.toLowerCase(), row!.id);
        bump(counts.glossaryTerms, "created");
      } else {
        termIds.set(g.term.toLowerCase(), ex.id);
        if (differs(ex, fields)) {
          await tx.update(glossaryTerms).set(fields).where(eq(glossaryTerms.id, ex.id));
          bump(counts.glossaryTerms, "updated");
        } else bump(counts.glossaryTerms, "unchanged");
      }
    }
    for (const s of pkg.sections) {
      const sid = sectionIds.get(s.ref)!;
      await tx.delete(sectionGlossaryTerms).where(eq(sectionGlossaryTerms.sectionId, sid));
      const rows = [...new Set(s.glossaryTerms.map((t) => termIds.get(t.toLowerCase())).filter((x): x is string => Boolean(x)))].map((termId) => ({ sectionId: sid, termId, tenantId: tenant }));
      if (rows.length) await tx.insert(sectionGlossaryTerms).values(rows);
      counts.glossaryLinks += rows.length;
    }

    // ---- Question banks and pools ------------------------------------------------------
    const bankIds = new Map<string, string>();
    const ensureBank = async (moduleId: string, externalRef: string, componentRef: string, title: string) => {
      const key = `${moduleId}|${externalRef}`;
      const known = bankIds.get(key);
      if (known) return known;
      const [ex] = await tx.select().from(questionBanks).where(and(eq(questionBanks.moduleId, moduleId), eq(questionBanks.externalRef, externalRef), tenantIs(questionBanks.tenantId, tenant)));
      let id: string;
      if (!ex) {
        const [row] = await tx.insert(questionBanks).values({ moduleId, externalRef, curriculumComponentRef: componentRef, title, tenantId: tenant }).returning({ id: questionBanks.id });
        id = row!.id;
        bump(counts.questionBanks, "created");
      } else {
        id = ex.id;
        if (differs(ex, { curriculumComponentRef: componentRef, title })) {
          await tx.update(questionBanks).set({ curriculumComponentRef: componentRef, title }).where(eq(questionBanks.id, id));
          bump(counts.questionBanks, "updated");
        } else bump(counts.questionBanks, "unchanged");
      }
      bankIds.set(key, id);
      return id;
    };
    const componentModule = new Map(pkg.components.map((c) => [c.ref, c.moduleRef]));
    const sectionByRef = new Map(pkg.sections.map((s) => [s.ref, s]));
    const poolIds = new Map<string, string>();
    const ensurePool = async (sectionId: string) => {
      const known = poolIds.get(sectionId);
      if (known) return known;
      const [ex] = await tx.select({ id: sectionQuestionPools.id }).from(sectionQuestionPools).where(eq(sectionQuestionPools.sectionId, sectionId));
      const id = ex?.id ?? (await tx.insert(sectionQuestionPools).values({ sectionId, minPoolSize: 3 }).returning({ id: sectionQuestionPools.id }))[0]!.id;
      poolIds.set(sectionId, id);
      return id;
    };

    // ---- Questions -----------------------------------------------------------------------
    const versionContent = (x: QuestionData) => ({
      stem: x.stem,
      feedback: x.explanation,
      difficulty: x.difficulty,
      cognitiveLevel: x.cognitiveLevel,
      sourceRef: x.sourceRef,
    });
    const insertOptions = async (versionId: string, x: QuestionData) => {
      await tx.insert(answerOptions).values(
        x.options.map((o, i) => ({ questionVersionId: versionId, label: o.label, isCorrect: o.correct, pinnedPosition: o.pinned, authorOrder: i + 1 })),
      );
    };
    for (const x of pkg.questions) {
      const section = sectionByRef.get(x.sectionRef);
      const sectionId = section ? sectionIds.get(section.ref)! : null;
      let bankId: string;
      if (x.kind === "check") {
        bankId = await ensureBank(moduleIds.get(section!.moduleRef)!, `checks:${section!.ref}`, section!.components[0] ?? x.componentRef, `Section check: ${section!.ref}`);
      } else {
        const mref = componentModule.get(x.componentRef)!;
        bankId = await ensureBank(moduleIds.get(mref)!, `bank:${x.componentRef}`, x.componentRef, `Question bank: ${x.componentRef}`);
      }
      const meta = { bankId, curriculumComponentRef: x.componentRef, sectionId };
      const [ex] = await tx.select().from(questions).where(and(eq(questions.externalRef, x.ref), tenantIs(questions.tenantId, tenant)));
      let questionId: string;
      if (!ex) {
        const [row] = await tx.insert(questions).values({ ...meta, externalRef: x.ref, status: "draft", tenantId: tenant }).returning({ id: questions.id });
        questionId = row!.id;
        const [v] = await tx.insert(questionVersions).values({ questionId, versionNo: 1, type: "single", maxMarks: 1, ...versionContent(x) }).returning({ id: questionVersions.id });
        await insertOptions(v!.id, x);
        await tx.update(questions).set({ currentVersionId: v!.id }).where(eq(questions.id, questionId));
        bump(counts.questions, "created");
      } else {
        questionId = ex.id;
        if (ex.status === "retired") {
          note("warning", "retired", x.ref, "The question is retired in the LMS; the package version was not imported.");
          bump(counts.questions, "unchanged");
        } else {
          const metaChanged = differs(ex, meta);
          if (metaChanged) await tx.update(questions).set(meta).where(eq(questions.id, questionId));
          const [latest] = await tx.select().from(questionVersions).where(eq(questionVersions.questionId, questionId)).orderBy(desc(questionVersions.versionNo)).limit(1);
          const opts = latest ? await tx.select().from(answerOptions).where(eq(answerOptions.questionVersionId, latest.id)).orderBy(asc(answerOptions.authorOrder)) : [];
          const same =
            latest &&
            !differs(latest, versionContent(x)) &&
            opts.map(optionKey).join("\n") === x.options.map(optionKey).join("\n");
          if (same) {
            bump(counts.questions, metaChanged ? "updated" : "unchanged");
          } else if (latest?.editedInLms) {
            const [base] = await tx
              .select()
              .from(questionVersions)
              .where(and(eq(questionVersions.questionId, questionId), eq(questionVersions.editedInLms, false)))
              .orderBy(desc(questionVersions.versionNo))
              .limit(1);
            let changed: boolean | null = null;
            if (base) {
              const baseOpts = await tx.select().from(answerOptions).where(eq(answerOptions.questionVersionId, base.id)).orderBy(asc(answerOptions.authorOrder));
              changed = differs(base, versionContent(x)) || baseOpts.map(optionKey).join("\n") !== x.options.map(optionKey).join("\n");
            }
            keepLmsEdit(x.ref, "question", changed);
            bump(counts.questions, metaChanged ? "updated" : "unchanged");
          } else if (latest && !latest.firstServedAt && !(await hasApproval(tx, "question_version", latest.id, latest.versionNo))) {
            await tx.update(questionVersions).set(versionContent(x)).where(eq(questionVersions.id, latest.id));
            await tx.delete(answerOptions).where(eq(answerOptions.questionVersionId, latest.id));
            await insertOptions(latest.id, x);
            bump(counts.questions, "updated");
          } else {
            const versionNo = (latest?.versionNo ?? 0) + 1;
            const [v] = await tx.insert(questionVersions).values({ questionId, versionNo, type: "single", maxMarks: 1, ...versionContent(x) }).returning({ id: questionVersions.id });
            await insertOptions(v!.id, x);
            // A draft question shows its newest version; an active one keeps its approved version until this is approved.
            if (ex.status === "draft") await tx.update(questions).set({ currentVersionId: v!.id }).where(eq(questions.id, questionId));
            counts.questions.newVersions += 1;
            note("info", "new_version", x.ref, `Changed since it was approved or served: version ${versionNo} was created and waits for approval.`);
          }
        }
      }
      if (x.kind === "check" && sectionId) {
        const poolId = await ensurePool(sectionId);
        const added = await tx.insert(sectionPoolQuestions).values({ poolId, questionId }).onConflictDoNothing().returning({ q: sectionPoolQuestions.questionId });
        counts.poolLinks += added.length;
      }
    }

    // ---- Practical briefs and rubrics --------------------------------------------------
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
      const [ex] = await tx.select().from(practicalBriefs).where(and(eq(practicalBriefs.externalRef, b.ref), tenantIs(practicalBriefs.tenantId, tenant)));
      let bid: string;
      if (!ex) {
        const [row] = await tx.insert(practicalBriefs).values({ ...fields, externalRef: b.ref, tenantId: tenant, status: "draft", importHash }).returning({ id: practicalBriefs.id });
        bid = row!.id;
        await tx.insert(briefCriteria).values(wantCriteria.map((c) => ({ ...c, briefId: bid, tenantId: tenant })));
        await tx.insert(briefVariants).values(wantVariants.map((v) => ({ ...v, briefId: bid, status: "active" as const })));
        counts.briefCriteria += wantCriteria.length;
        counts.briefVariants += wantVariants.length;
        bump(counts.briefs, "created");
      } else {
        bid = ex.id;
        const haveCriteria = await tx.select().from(briefCriteria).where(eq(briefCriteria.briefId, bid)).orderBy(asc(briefCriteria.sortOrder));
        const haveVariants = await tx.select().from(briefVariants).where(eq(briefVariants.briefId, bid)).orderBy(asc(briefVariants.label));
        const criteriaSame = JSON.stringify(haveCriteria.map((c) => [c.code, c.label, c.guidance, c.sortOrder])) === JSON.stringify(wantCriteria.map((c) => [c.code, c.label, c.guidance, c.sortOrder]));
        const variantsSame = JSON.stringify(haveVariants.map((v) => [v.label, v.variantInstructions])) === JSON.stringify([...wantVariants].sort((x, y) => x.label.localeCompare(y.label)).map((v) => [v.label, v.variantInstructions]));
        const fieldsSame = !differs(ex, fields);
        if (fieldsSame && criteriaSame && variantsSame) {
          if (ex.importHash !== importHash) await tx.update(practicalBriefs).set({ importHash }).where(eq(practicalBriefs.id, bid));
          bump(counts.briefs, "unchanged");
        } else if (ex.editedInLmsAt) {
          keepLmsEdit(b.ref, "practical brief", ex.importHash ? ex.importHash !== importHash : null);
          bump(counts.briefs, "unchanged");
        } else if (ex.status === "published" || (await hasApproval(tx, "practical_brief", bid, 1))) {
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

    // ---- Review flags ----------------------------------------------------------------------
    const questionIdsByRef = new Map(
      (await tx.select({ id: questions.id, ref: questions.externalRef }).from(questions).where(and(tenantIs(questions.tenantId, tenant), inArray(questions.externalRef, pkg.questions.map((x) => x.ref).concat(["__none__"]))))).map((r) => [r.ref!, r.id]),
    );
    const resolveTarget = (type: string, ref: string): string | undefined => {
      if (type === "section") return sectionIds.get(ref);
      if (type === "question") return questionIdsByRef.get(ref);
      if (type === "practical_brief") return briefIds.get(ref);
      if (type === "module") return moduleIds.get(ref);
      if (type === "qualification") return qid;
      return undefined;
    };
    for (const f of pkg.flags) {
      const targetId = resolveTarget(f.targetType, f.targetRef);
      if (!targetId) {
        note("warning", "flag_target", f.sourceRef, `No ${f.targetType} ${f.targetRef} to attach the review flag to.`);
        continue;
      }
      const fingerprint = sha256([tenant, f.targetType, f.targetRef, f.source, f.note].join("|"));
      const inserted = await tx
        .insert(reviewFlags)
        .values({ tenantId: tenant, targetType: f.targetType, targetId, source: f.source, sourceRef: f.sourceRef, note: f.note, fingerprint })
        .onConflictDoNothing()
        .returning({ id: reviewFlags.id });
      if (inserted.length) counts.flagsCreated += 1;
      else counts.flagsExisting += 1;
    }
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
