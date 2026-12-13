import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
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
  blueprintKind,
  lifecycleStatus,
  publishStatus,
  questionType,
} from "./enums";
import { modules, qualifications, sections } from "./curriculum";

export const questionBanks = pgTable(
  "question_banks",
  {
    id: id(),
    tenantId: tenantId(),
    moduleId: uuid()
      .notNull()
      .references(() => modules.id),
    curriculumComponentRef: text().notNull(),
    title: text().notNull(),
    // Package id, e.g. "bank:KM-02-KT01-KT0101" or "checks:KM-02-S01".
    externalRef: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("question_banks_module_idx").on(t.moduleId),
    uniqueIndex("question_banks_tenant_external_ref_uq")
      .on(tenantKey(t.tenantId), t.moduleId, t.externalRef)
      .where(sql`${t.externalRef} IS NOT NULL`),
  ],
);

export const questions = pgTable(
  "questions",
  {
    id: id(),
    bankId: uuid()
      .notNull()
      .references(() => questionBanks.id),
    tenantId: tenantId(),
    // The version learners are served. A newer version waits for approval and
    // becomes current only when a moderator approves it (ADR-019).
    currentVersionId: uuid().references((): AnyPgColumn => questionVersions.id),
    status: lifecycleStatus().notNull().default("draft"),
    // The course the question belongs to. Package ids repeat between courses
    // (every QCTO programme has a KM-01-S01-Q01), so they are unique per course.
    qualificationId: uuid().references(() => qualifications.id),
    // Package id, e.g. "KM-02-S01-Q01" or "KM-02-B001".
    externalRef: text(),
    curriculumComponentRef: text(),
    sectionId: uuid().references(() => sections.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("questions_bank_idx").on(t.bankId),
    uniqueIndex("questions_tenant_qualification_external_ref_uq")
      .on(tenantKey(t.tenantId), t.qualificationId, t.externalRef)
      .where(sql`${t.externalRef} IS NOT NULL`),
    check(
      "questions_external_ref_has_qualification",
      sql`${t.externalRef} IS NULL OR ${t.qualificationId} IS NOT NULL`,
    ),
  ],
);

/**
 * Immutable once served: when `first_served_at` is set (automatically, when an
 * attempt item references the version), UPDATE and DELETE are rejected by a
 * trigger, and so are changes to its answer options. Editing a question means
 * creating a new version.
 */
export const questionVersions = pgTable(
  "question_versions",
  {
    id: id(),
    questionId: uuid()
      .notNull()
      .references(() => questions.id),
    versionNo: integer().notNull(),
    stem: text().notNull(),
    type: questionType().notNull().default("single"),
    feedback: text(),
    // Marks for the item: 1 for single/multi; the rubric total for short answers.
    maxMarks: integer().notNull().default(1),
    difficulty: text(),
    cognitiveLevel: text(),
    sourceRef: text(),
    firstServedAt: timestamp({ withTimezone: true }),
    // Written in the LMS question editor, not by the content importer. A
    // re-import leaves the question alone and reports it (design.md §14, 2026-12-03).
    editedInLms: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    unique("question_versions_question_version_uq").on(
      t.questionId,
      t.versionNo,
    ),
    check("question_versions_version_positive", sql`${t.versionNo} >= 1`),
    check("question_versions_max_marks", sql`${t.maxMarks} >= 1`),
    check(
      "question_versions_difficulty",
      sql`${t.difficulty} IS NULL OR ${t.difficulty} IN ('easy', 'medium', 'hard')`,
    ),
    check(
      "question_versions_cognitive_level",
      sql`${t.cognitiveLevel} IS NULL OR ${t.cognitiveLevel} IN ('recall', 'understand', 'apply', 'analyse', 'evaluate', 'create')`,
    ),
  ],
);

/**
 * Marking rubric for a short-answer version: criteria with a mark range
 * (0..max_marks). Frozen with the version once it has been served.
 */
export const rubricCriteria = pgTable(
  "rubric_criteria",
  {
    id: id(),
    questionVersionId: uuid()
      .notNull()
      .references(() => questionVersions.id),
    label: text().notNull(),
    guidance: text(),
    maxMarks: integer().notNull(),
    sortOrder: smallint().notNull(),
  },
  (t) => [
    unique("rubric_criteria_version_order_uq").on(
      t.questionVersionId,
      t.sortOrder,
    ),
    check("rubric_criteria_max_marks", sql`${t.maxMarks} BETWEEN 1 AND 100`),
  ],
);

export const answerOptions = pgTable(
  "answer_options",
  {
    id: id(),
    questionVersionId: uuid()
      .notNull()
      .references(() => questionVersions.id),
    label: text().notNull(),
    // Server-only: never sent to a learner session (randomization.md §6).
    isCorrect: boolean().notNull().default(false),
    // Fixed display position, e.g. "All of the above" = -1 (last).
    pinnedPosition: smallint(),
    authorOrder: smallint().notNull(),
  },
  (t) => [
    unique("answer_options_version_order_uq").on(
      t.questionVersionId,
      t.authorOrder,
    ),
    index("answer_options_version_idx").on(t.questionVersionId),
  ],
);

/** The pool a section's single check question is drawn from. */
export const sectionQuestionPools = pgTable(
  "section_question_pools",
  {
    id: id(),
    sectionId: uuid()
      .notNull()
      .references(() => sections.id),
    minPoolSize: integer().notNull().default(3),
    createdAt: createdAt(),
  },
  (t) => [
    unique("section_question_pools_section_uq").on(t.sectionId),
    check("section_question_pools_min_size", sql`${t.minPoolSize} >= 1`),
  ],
);

export const sectionPoolQuestions = pgTable(
  "section_pool_questions",
  {
    poolId: uuid()
      .notNull()
      .references(() => sectionQuestionPools.id, { onDelete: "cascade" }),
    questionId: uuid()
      .notNull()
      .references(() => questions.id),
  },
  (t) => [
    primaryKey({
      name: "section_pool_questions_pk",
      columns: [t.poolId, t.questionId],
    }),
  ],
);

export const assessmentBlueprints = pgTable(
  "assessment_blueprints",
  {
    id: id(),
    moduleId: uuid()
      .notNull()
      .references(() => modules.id),
    title: text().notNull(),
    kind: blueprintKind().notNull(),
    maxAttempts: integer().notNull().default(1),
    timeLimitMinutes: integer(),
    passMarkPercent: integer().notNull(),
    inPersonOnly: boolean().notNull().default(false),
    // Show correct answers and explanations after submission (formative default).
    showAnswers: boolean().notNull().default(false),
    // Rules are locked once published, so every paper follows the same blueprint.
    status: publishStatus().notNull().default("draft"),
    publishedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("assessment_blueprints_max_attempts", sql`${t.maxAttempts} >= 1`),
    check(
      "assessment_blueprints_time_limit",
      sql`${t.timeLimitMinutes} IS NULL OR ${t.timeLimitMinutes} > 0`,
    ),
    check(
      "assessment_blueprints_pass_mark",
      sql`${t.passMarkPercent} BETWEEN 0 AND 100`,
    ),
    // Summative papers are written only at supervised assessment days.
    check(
      "assessment_blueprints_summative_in_person",
      sql`${t.kind} <> 'summative' OR ${t.inPersonOnly}`,
    ),
    // A short course's final exam is taken online, any time (ADR-022). Compared
    // as text: 0030 adds the enum value in the same transaction.
    check(
      "assessment_blueprints_final_online",
      sql`${t.kind}::text <> 'final' OR NOT ${t.inPersonOnly}`,
    ),
    check(
      "assessment_blueprints_published_at",
      sql`(${t.status} = 'published') = (${t.publishedAt} IS NOT NULL)`,
    ),
  ],
);

/** "From bank X / curriculum component Y, draw N questions." */
export const blueprintRules = pgTable(
  "blueprint_rules",
  {
    id: id(),
    blueprintId: uuid()
      .notNull()
      .references(() => assessmentBlueprints.id, { onDelete: "cascade" }),
    bankId: uuid()
      .notNull()
      .references(() => questionBanks.id),
    curriculumComponentRef: text().notNull(),
    questionCount: integer().notNull(),
  },
  (t) => [
    unique("blueprint_rules_blueprint_bank_uq").on(t.blueprintId, t.bankId),
    check("blueprint_rules_question_count", sql`${t.questionCount} > 0`),
  ],
);
