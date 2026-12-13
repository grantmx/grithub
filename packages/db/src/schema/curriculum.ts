import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, tenantId, tenantKey, updatedAt } from "./columns";
import {
  briefMode,
  contentKind,
  courseKind,
  libraryResourceKind,
  lifecycleStatus,
  moduleType,
  publishStatus,
  qualificationStatus,
} from "./enums";

/**
 * Topics group courses on the learner's Learn page (design.md §14, 2026-11-14).
 * Managed by the SDP admin; listed in sort_order, then name.
 */
export const topics = pgTable(
  "topics",
  {
    id: id(),
    tenantId: tenantId(),
    name: text().notNull(),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("topics_tenant_name_uq").on(
      tenantKey(t.tenantId),
      sql`lower(${t.name})`,
    ),
    check("topics_name_length", sql`char_length(${t.name}) BETWEEN 1 AND 60`),
  ],
);

export const qualifications = pgTable(
  "qualifications",
  {
    id: id(),
    tenantId: tenantId(),
    // Stable id from a content package (e.g. the Skills Programme id), for idempotent imports.
    externalRef: text(),
    // Non-accredited short courses (ADR-022) have no QCTO codes or NQF level.
    kind: courseKind().notNull().default("accredited"),
    saqaId: text(),
    // Required for accredited courses (CHECK qualifications_accredited_codes).
    curriculumCode: text(),
    skillsProgrammeId: text(),
    credits: integer(),
    durationDays: integer(),
    // Final integrated summative assessment (FISA) settings from the programme document.
    fisaMaxHours: integer(),
    fisaPassMarkPercent: integer(),
    title: text().notNull(),
    nqfLevel: smallint(),
    status: qualificationStatus().notNull().default("draft"),
    // Deprecated (design.md §14, 2026-12-06 "Several topics"): topics now live
    // in qualification_topics. Kept in step with the course's first topic so
    // the previous deploy keeps working; drop in a later (contract) migration.
    topicId: uuid().references(() => topics.id, { onDelete: "set null" }),
    // Browse list (Learn page): a one-to-two sentence summary written by the SDP admin.
    summary: text(),
    // Course page (ADR-023): cover image (private Blob key, served only
    // through /courses/:id/cover), its alt text, and a Markdown overview.
    coverBlobKey: text(),
    coverAlt: text(),
    overview: text(),
    // One line under the title on the course page and syllabus, e.g.
    // "Unlocking the power of conversational AI" (design.md §14, 2026-12-06).
    subtitle: text(),
    // Price in cents (rand). Null = free. Paid courses cannot be enrolled in
    // until the purchase flow exists (design.md §14, 2026-12-06).
    priceCents: integer(),
    // Accredited programmes: one line under the price when it can vary, e.g.
    // "Bursaries and SETA funding available"; the card then shows "From R…"
    // (design.md §14, 2026-12-13). Set in the LMS only, never by an import.
    priceNote: text(),
    // Coding programmes get Fundisa's panel (chat + code editor) on their
    // lessons (design.md §14, 2026-12-11). Set on the admin course edit page
    // or from `coding_partner` in the package; an LMS edit wins over re-imports.
    codingPartner: boolean().notNull().default(false),
    // Fundisa's welcome on the course home (design.md §14, 2026-12-13): the
    // script an SDP admin writes in Admin → Courses (LMS only, never an
    // import), recorded with ElevenLabs on save and kept in private storage
    // (course-welcome/<id>/<hash>.mp3, served by /courses/:id/welcome). No
    // script = no welcome. The script is also the transcript.
    welcomeScript: text(),
    welcomeAudioKey: text(),
    welcomeAudioSeconds: integer(),
    codingPartnerEditedAt: timestamp({ withTimezone: true }),
    // Set when an SDP admin edits the field in the LMS: re-imports then leave
    // that field alone (design.md §14, 2026-12-06).
    coverEditedAt: timestamp({ withTimezone: true }),
    overviewEditedAt: timestamp({ withTimezone: true }),
    priceEditedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    uniqueIndex("qualifications_tenant_curriculum_code_uq").on(
      tenantKey(t.tenantId),
      t.curriculumCode,
    ),
    uniqueIndex("qualifications_tenant_external_ref_uq")
      .on(tenantKey(t.tenantId), t.externalRef)
      .where(sql`${t.externalRef} IS NOT NULL`),
    check(
      "qualifications_credits_positive",
      sql`${t.credits} IS NULL OR ${t.credits} > 0`,
    ),
    check(
      "qualifications_duration_positive",
      sql`${t.durationDays} IS NULL OR ${t.durationDays} > 0`,
    ),
    check(
      "qualifications_fisa_hours_positive",
      sql`${t.fisaMaxHours} IS NULL OR ${t.fisaMaxHours} > 0`,
    ),
    check(
      "qualifications_fisa_pass_mark_range",
      sql`${t.fisaPassMarkPercent} IS NULL OR ${t.fisaPassMarkPercent} BETWEEN 0 AND 100`,
    ),
    check(
      "qualifications_nqf_level_range",
      sql`${t.nqfLevel} IS NULL OR ${t.nqfLevel} BETWEEN 1 AND 10`,
    ),
    check(
      "qualifications_accredited_codes",
      sql`${t.kind} = 'short_course' OR (${t.curriculumCode} IS NOT NULL AND ${t.nqfLevel} IS NOT NULL)`,
    ),
    check(
      "qualifications_summary_length",
      sql`${t.summary} IS NULL OR char_length(${t.summary}) <= 300`,
    ),
    check(
      "qualifications_cover_alt",
      sql`${t.coverBlobKey} IS NULL OR char_length(${t.coverAlt}) BETWEEN 1 AND 200`,
    ),
    check(
      "qualifications_overview_length",
      sql`${t.overview} IS NULL OR char_length(${t.overview}) <= 20000`,
    ),
    check(
      "qualifications_subtitle_length",
      sql`${t.subtitle} IS NULL OR char_length(${t.subtitle}) BETWEEN 1 AND 120`,
    ),
    check(
      "qualifications_price_positive",
      sql`${t.priceCents} IS NULL OR ${t.priceCents} > 0`,
    ),
    index("qualifications_topic_idx").on(t.topicId),
  ],
);

/**
 * A course's topics (design.md §14, 2026-12-06 "Several topics"): a course can
 * sit under any number of topics on Learn and Admin → Courses; none = "Other
 * courses". Deleting a topic or course removes its rows.
 */
export const qualificationTopics = pgTable(
  "qualification_topics",
  {
    tenantId: tenantId(),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id, { onDelete: "cascade" }),
    topicId: uuid()
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({
      name: "qualification_topics_pk",
      columns: [t.qualificationId, t.topicId],
    }),
    index("qualification_topics_topic_idx").on(t.topicId),
  ],
);

export const modules = pgTable(
  "modules",
  {
    id: id(),
    tenantId: tenantId(),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id),
    code: text().notNull(),
    // Package id, e.g. "KM-02".
    externalRef: text(),
    type: moduleType().notNull(),
    title: text().notNull(),
    // Null only for short-course modules (ADR-022); the importer requires it for QCTO packages.
    credits: integer(),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("modules_qualification_code_uq").on(t.qualificationId, t.code),
    uniqueIndex("modules_tenant_external_ref_uq")
      .on(tenantKey(t.tenantId), t.qualificationId, t.externalRef)
      .where(sql`${t.externalRef} IS NOT NULL`),
    check(
      "modules_credits_positive",
      sql`${t.credits} IS NULL OR ${t.credits} > 0`,
    ),
  ],
);

export const sections = pgTable(
  "sections",
  {
    id: id(),
    tenantId: tenantId(),
    moduleId: uuid()
      .notNull()
      .references(() => modules.id),
    title: text().notNull(),
    // First curriculum component; the full list is section_components.
    curriculumComponentRef: text().notNull(),
    // Package id, e.g. "KM-02-S01".
    externalRef: text(),
    estimatedMinutes: integer(),
    outcomes: text().array().notNull().default(sql`'{}'::text[]`),
    sourceRefs: text().array().notNull().default(sql`'{}'::text[]`),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("sections_module_idx").on(t.moduleId),
    uniqueIndex("sections_tenant_external_ref_uq")
      .on(tenantKey(t.tenantId), t.moduleId, t.externalRef)
      .where(sql`${t.externalRef} IS NOT NULL`),
    check(
      "sections_estimated_minutes_positive",
      sql`${t.estimatedMinutes} IS NULL OR ${t.estimatedMinutes} > 0`,
    ),
  ],
);

/**
 * One piece of content in a section. Text is the core; audio and video are
 * optional extras and need a transcript before they can be published
 * (design.md §10).
 */
export const contentItems = pgTable(
  "content_items",
  {
    id: id(),
    sectionId: uuid()
      .notNull()
      .references(() => sections.id),
    kind: contentKind().notNull(),
    title: text().notNull(),
    body: text(),
    mediaAssetId: text(),
    // Mux playback id (signed playback policy) and estimated size for the
    // "6 min · ~25 MB" label shown before the learner chooses to load it.
    mediaPlaybackId: text(),
    mediaSizeBytes: bigint({ mode: "number" }),
    durationSeconds: integer(),
    transcript: text(),
    // True when the section text itself is the transcript of this media.
    transcriptIsSectionText: boolean().notNull().default(false),
    // BCP 47 language of the video's captions track (required to publish video).
    captionsLanguage: text(),
    storageKey: text(),
    externalUrl: text(),
    sortOrder: integer().notNull().default(0),
    status: publishStatus().notNull().default("draft"),
    version: integer().notNull().default(1),
    // Written in the LMS lesson-text editor, not by the content importer (see question_versions.edited_in_lms).
    editedInLms: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("content_items_section_idx").on(t.sectionId),
    check(
      "content_items_text_has_body",
      sql`${t.kind} <> 'text' OR ${t.body} IS NOT NULL`,
    ),
    check(
      "content_items_media_has_asset",
      sql`${t.kind} NOT IN ('audio', 'video') OR ${t.mediaAssetId} IS NOT NULL`,
    ),
    check(
      "content_items_published_media_has_transcript",
      sql`${t.kind} NOT IN ('audio', 'video') OR ${t.status} = 'draft' OR ${t.transcript} IS NOT NULL OR ${t.transcriptIsSectionText}`,
    ),
    check(
      "content_items_published_video_has_captions",
      sql`${t.kind} <> 'video' OR ${t.status} = 'draft' OR ${t.captionsLanguage} IS NOT NULL`,
    ),
    check(
      "content_items_media_size_positive",
      sql`${t.mediaSizeBytes} IS NULL OR ${t.mediaSizeBytes} > 0`,
    ),
    check(
      "content_items_document_has_storage_key",
      sql`${t.kind} <> 'document' OR ${t.storageKey} IS NOT NULL`,
    ),
    check(
      "content_items_link_is_https",
      sql`${t.kind} <> 'external_link' OR ${t.externalUrl} ~ '^https://'`,
    ),
    check("content_items_version_positive", sql`${t.version} >= 1`),
  ],
);

export const practicalBriefs = pgTable(
  "practical_briefs",
  {
    id: id(),
    tenantId: tenantId(),
    moduleId: uuid()
      .notNull()
      .references(() => modules.id),
    // The course the brief belongs to: package ids repeat between courses.
    qualificationId: uuid().references(() => qualifications.id),
    curriculumComponentRef: text().notNull(),
    // Package id, e.g. "PM-02-PS07-BRIEF".
    externalRef: text(),
    title: text().notNull(),
    instructions: text().notNull(),
    // Plain-text summary; the structured rubric is brief_criteria.
    assessmentCriteria: text().notNull(),
    // Assessor and moderator only, never sent to learners: expected results,
    // acceptable answers and assessor notes from the marking rubric.
    markingGuide: text(),
    mode: briefMode().notNull().default("submission"),
    maxAttempts: integer().notNull().default(2),
    // Criteria and variants are locked once published (every variant shares them).
    status: publishStatus().notNull().default("draft"),
    publishedAt: timestamp({ withTimezone: true }),
    // Criteria or variants changed in the LMS after import: a re-import leaves the brief alone.
    editedInLmsAt: timestamp({ withTimezone: true }),
    // SHA-256 of the brief as last imported, to tell whether the package changed it since.
    importHash: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("practical_briefs_module_idx").on(t.moduleId),
    uniqueIndex("practical_briefs_tenant_qualification_external_ref_uq")
      .on(tenantKey(t.tenantId), t.qualificationId, t.externalRef)
      .where(sql`${t.externalRef} IS NOT NULL`),
    check(
      "practical_briefs_external_ref_has_qualification",
      sql`${t.externalRef} IS NULL OR ${t.qualificationId} IS NOT NULL`,
    ),
    check(
      "practical_briefs_max_attempts",
      sql`${t.maxAttempts} BETWEEN 1 AND 10`,
    ),
    check(
      "practical_briefs_published_at",
      sql`(${t.status} = 'published') = (${t.publishedAt} IS NOT NULL)`,
    ),
  ],
);

/**
 * Practical rubric: assessment criteria judged Met / Not yet met. Shared by
 * every variant of the brief (equivalent tasks, same criteria).
 */
export const briefCriteria = pgTable(
  "brief_criteria",
  {
    id: id(),
    tenantId: tenantId(),
    briefId: uuid()
      .notNull()
      .references(() => practicalBriefs.id),
    code: text().notNull(),
    label: text().notNull(),
    guidance: text(),
    sortOrder: smallint().notNull(),
  },
  (t) => [
    unique("brief_criteria_brief_code_uq").on(t.tenantId, t.briefId, t.code),
    unique("brief_criteria_brief_order_uq").on(
      t.tenantId,
      t.briefId,
      t.sortOrder,
    ),
  ],
);

export const briefVariants = pgTable(
  "brief_variants",
  {
    id: id(),
    briefId: uuid()
      .notNull()
      .references(() => practicalBriefs.id),
    label: text().notNull(),
    variantInstructions: text().notNull(),
    status: lifecycleStatus().notNull().default("draft"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("brief_variants_brief_label_uq").on(t.briefId, t.label)],
);

/** Supplementary resources per programme (digital library, Form 5 4.2.7). */
export const libraryResources = pgTable(
  "library_resources",
  {
    id: id(),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id),
    title: text().notNull(),
    description: text(),
    kind: libraryResourceKind().notNull(),
    url: text(),
    storageKey: text(),
    sortOrder: integer().notNull().default(0),
    published: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("library_resources_qualification_idx").on(t.qualificationId),
    check(
      "library_resources_link_is_https",
      sql`${t.kind} <> 'link' OR ${t.url} ~ '^https://'`,
    ),
    check(
      "library_resources_document_has_storage_key",
      sql`${t.kind} <> 'document' OR ${t.storageKey} IS NOT NULL`,
    ),
  ],
);
