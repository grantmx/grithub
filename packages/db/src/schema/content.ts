import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  bigint,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, tenantId, tenantKey, updatedAt } from "./columns";
import {
  approvalOutcome,
  approvalStage,
  approvalTarget,
  lifecycleStatus,
  mediaScriptKind,
  sectionAudioStatus,
  reviewFlagSource,
  reviewFlagStatus,
  reviewFlagTarget,
} from "./enums";
import { qualifications, sections } from "./curriculum";
import { users } from "./people";

/**
 * Every curriculum component of a qualification (topics, topic elements,
 * practical activities, IACs...), from the curriculum document. Traceability is
 * by component: sections, questions and briefs point at these refs.
 */
export const curriculumComponents = pgTable(
  "curriculum_components",
  {
    id: id(),
    tenantId: tenantId(),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id),
    // e.g. "KM-02-KT01-KT0101"
    componentRef: text().notNull(),
    // e.g. "KM-02"
    moduleRef: text().notNull(),
    type: text().notNull(),
    parentRef: text(),
    // Topic weight: also the assessment blueprint weight for the topic.
    weightPercent: integer(),
    text: text().notNull(),
    subItems: text(),
    sourceRef: text(),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("curriculum_components_tenant_ref_uq").on(
      tenantKey(t.tenantId),
      t.qualificationId,
      t.componentRef,
    ),
    index("curriculum_components_module_idx").on(t.qualificationId, t.moduleRef),
    check(
      "curriculum_components_weight_range",
      sql`${t.weightPercent} IS NULL OR ${t.weightPercent} BETWEEN 0 AND 100`,
    ),
  ],
);

/** The curriculum components a section teaches (a section can cover several). */
export const sectionComponents = pgTable(
  "section_components",
  {
    tenantId: tenantId(),
    sectionId: uuid()
      .notNull()
      .references(() => sections.id, { onDelete: "cascade" }),
    componentId: uuid()
      .notNull()
      .references(() => curriculumComponents.id),
    sortOrder: smallint().notNull().default(0),
  },
  (t) => [
    primaryKey({
      name: "section_components_pk",
      columns: [t.sectionId, t.componentId],
    }),
    index("section_components_component_idx").on(t.componentId),
  ],
);

export const glossaryTerms = pgTable(
  "glossary_terms",
  {
    id: id(),
    tenantId: tenantId(),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id),
    term: text().notNull(),
    definition: text().notNull(),
    firstSectionId: uuid().references(() => sections.id, {
      onDelete: "set null",
    }),
    status: lifecycleStatus().notNull().default("draft"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("glossary_terms_tenant_term_uq").on(
      tenantKey(t.tenantId),
      t.qualificationId,
      sql`lower(${t.term})`,
    ),
    check("glossary_terms_term_length", sql`char_length(${t.term}) BETWEEN 1 AND 120`),
  ],
);

export const sectionGlossaryTerms = pgTable(
  "section_glossary_terms",
  {
    tenantId: tenantId(),
    sectionId: uuid()
      .notNull()
      .references(() => sections.id, { onDelete: "cascade" }),
    termId: uuid()
      .notNull()
      .references(() => glossaryTerms.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({
      name: "section_glossary_terms_pk",
      columns: [t.sectionId, t.termId],
    }),
  ],
);

/**
 * Optional production scripts for a section's audio or video. Not learner
 * text: the section text must work on its own (design.md §10).
 */
export const sectionMediaScripts = pgTable(
  "section_media_scripts",
  {
    id: id(),
    tenantId: tenantId(),
    sectionId: uuid()
      .notNull()
      .references(() => sections.id, { onDelete: "cascade" }),
    kind: mediaScriptKind().notNull(),
    // BCP 47 language of the script ("en" today; one row per language later).
    language: text().notNull().default("en"),
    script: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("section_media_scripts_section_kind_lang_uq").on(
      tenantKey(t.tenantId),
      t.sectionId,
      t.kind,
      t.language,
    ),
  ],
);

/**
 * Narration generated from a section's audio script, one per section and
 * language (lib/server/sectionAudio.ts). Made only once the section text is
 * approved, and remade when the script, voice or model changes (script_hash).
 * The MP3 is private (Vercel Blob) and reaches learners only through a
 * short-lived signed link issued after an enrolment check.
 */
export const sectionAudio = pgTable(
  "section_audio",
  {
    id: id(),
    tenantId: tenantId(),
    sectionId: uuid()
      .notNull()
      .references(() => sections.id, { onDelete: "cascade" }),
    language: text().notNull().default("en"),
    status: sectionAudioStatus().notNull().default("pending"),
    // sha256 of script + voice + model + format: what the stored audio was (or is to be) made from.
    scriptHash: text().notNull(),
    // Hash of the audio that is currently stored, if any (kept while a new version is pending).
    readyHash: text(),
    blobPathname: text(),
    sizeBytes: bigint({ mode: "number" }),
    durationSeconds: integer(),
    characters: integer(),
    voiceId: text(),
    modelId: text(),
    attempts: integer().notNull().default(0),
    // Short error code only (e.g. "http_429"); never script text or personal data.
    lastError: text(),
    generatedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("section_audio_section_lang_uq").on(
      tenantKey(t.tenantId),
      t.sectionId,
      t.language,
    ),
    index("section_audio_status_idx").on(t.status),
    check(
      "section_audio_ready_has_file",
      sql`${t.readyHash} IS NULL OR (${t.blobPathname} IS NOT NULL AND ${t.sizeBytes} > 0)`,
    ),
    check("section_audio_attempts_nonneg", sql`${t.attempts} >= 0`),
  ],
);

/**
 * Items a subject-matter reviewer must check, such as content added beyond
 * the source documents. Staff only: never sent to a learner session.
 */
export const reviewFlags = pgTable(
  "review_flags",
  {
    id: id(),
    tenantId: tenantId(),
    targetType: reviewFlagTarget().notNull(),
    targetId: uuid().notNull(),
    source: reviewFlagSource().notNull(),
    // Where the flag came from in the package, e.g. "added-content-log.csv row 12".
    sourceRef: text(),
    note: text().notNull(),
    // Stable hash of target + source + note, so re-imports never duplicate a flag.
    fingerprint: text().notNull(),
    status: reviewFlagStatus().notNull().default("open"),
    resolvedBy: uuid().references(() => users.id),
    resolvedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("review_flags_tenant_fingerprint_uq").on(
      tenantKey(t.tenantId),
      t.fingerprint,
    ),
    index("review_flags_target_idx").on(t.targetType, t.targetId),
    check(
      "review_flags_resolved",
      sql`(${t.status} = 'resolved') = (${t.resolvedAt} IS NOT NULL)`,
    ),
  ],
);

/**
 * Append-only approval records (ADR-019). A question version, section text
 * (content item version) or practical brief reaches learners only after an
 * assessor approves it and then a different moderator approves it. Database
 * triggers enforce the order, the roles and that approved content is never
 * edited in place (migration 0026).
 */
export const contentApprovals = pgTable(
  "content_approvals",
  {
    id: id(),
    tenantId: tenantId(),
    targetType: approvalTarget().notNull(),
    targetId: uuid().notNull(),
    // Version approved: question version number, content item version, 1 for briefs.
    targetVersion: integer().notNull(),
    stage: approvalStage().notNull(),
    outcome: approvalOutcome().notNull(),
    reviewerId: uuid().references(() => users.id),
    note: text(),
    // Back-filled for content already live before the workflow existed (migration 0026 only).
    legacy: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("content_approvals_one_approval_uq")
      .on(t.targetType, t.targetId, t.targetVersion, t.stage)
      .where(sql`${t.outcome} = 'approved'`),
    index("content_approvals_target_idx").on(t.targetType, t.targetId),
    check(
      "content_approvals_reviewer",
      sql`${t.legacy} OR ${t.reviewerId} IS NOT NULL`,
    ),
    check(
      "content_approvals_note_length",
      sql`${t.note} IS NULL OR char_length(${t.note}) <= 2000`,
    ),
    check("content_approvals_version_positive", sql`${t.targetVersion} >= 1`),
  ],
);
