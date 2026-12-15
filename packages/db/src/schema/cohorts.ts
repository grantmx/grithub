import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, tenantId, tenantKey, updatedAt } from "./columns";
import { attendanceStatus, groupNoticeKind, staffRole } from "./enums";
import { qualifications } from "./curriculum";
import { enrolments, users } from "./people";
import { assessmentCentres } from "./qcto";

export const cohorts = pgTable(
  "cohorts",
  {
    id: id(),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id),
    name: text().notNull(),
    startsOn: date().notNull(),
    // Null only for an open (self-enrol, self-paced) short-course cohort.
    endsOn: date(),
    // The standing cohort learners join with "Enrol" on a short course (ADR-022).
    openEnrolment: boolean().notNull().default(false),
    // QCTO: the scheduled EISA date and the centre where it is written
    // (LEISA column AM). The readiness file is due 3 months before eisa_on.
    eisaOn: date(),
    assessmentCentreId: uuid().references(() => assessmentCentres.id),
    // Minimum share of each moderation batch the moderator must sample (set by the SDP admin).
    moderationRatePercent: integer().notNull().default(25),
    // A monthly group of a paid course (ADR-025), created by the nightly job.
    rolling: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("cohorts_qualification_name_uq").on(t.qualificationId, t.name),
    check(
      "cohorts_dates_ordered",
      sql`${t.endsOn} IS NULL OR ${t.endsOn} >= ${t.startsOn}`,
    ),
    check(
      "cohorts_ends_on_unless_open",
      sql`${t.endsOn} IS NOT NULL OR ${t.openEnrolment}`,
    ),
    // One open cohort per course.
    uniqueIndex("cohorts_one_open_per_qualification_uq")
      .on(t.qualificationId)
      .where(sql`${t.openEnrolment}`),
    check(
      "cohorts_moderation_rate",
      sql`${t.moderationRatePercent} BETWEEN 1 AND 100`,
    ),
    // One monthly group per course per start date.
    uniqueIndex("cohorts_one_rolling_per_start_uq")
      .on(t.qualificationId, t.startsOn)
      .where(sql`${t.rolling}`),
    check("cohorts_rolling_has_end", sql`NOT ${t.rolling} OR (${t.endsOn} IS NOT NULL AND NOT ${t.openEnrolment})`),
    check(
      "cohorts_eisa_after_start",
      sql`${t.eisaOn} IS NULL OR ${t.eisaOn} >= ${t.startsOn}`,
    ),
  ],
);

export const assessmentDays = pgTable(
  "assessment_days",
  {
    id: id(),
    cohortId: uuid()
      .notNull()
      .references(() => cohorts.id),
    heldOn: date().notNull(),
    venue: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("assessment_days_cohort_date_uq").on(t.cohortId, t.heldOn)],
);

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    id: id(),
    enrolmentId: uuid()
      .notNull()
      .references(() => enrolments.id),
    assessmentDayId: uuid()
      .notNull()
      .references(() => assessmentDays.id),
    status: attendanceStatus().notNull(),
    // Staff checked the learner's identity document on the day (no ID number is stored).
    idVerifiedAt: timestamp({ withTimezone: true }),
    idVerifiedBy: uuid().references(() => users.id),
    recordedBy: uuid()
      .notNull()
      .references(() => users.id),
    recordedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("attendance_records_enrolment_day_uq").on(
      t.enrolmentId,
      t.assessmentDayId,
    ),
    index("attendance_records_day_idx").on(t.assessmentDayId),
    check(
      "attendance_records_id_verified_fields",
      sql`(${t.idVerifiedAt} IS NULL) = (${t.idVerifiedBy} IS NULL)`,
    ),
  ],
);

/**
 * Standing staff of a course with monthly groups (ADR-025): every new group
 * gets a role grant for each row. Facilitators set the group cap (20 learners
 * each); a course has at most one assessor.
 */
export const courseStaff = pgTable(
  "course_staff",
  {
    id: id(),
    tenantId: tenantId(),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: staffRole().notNull(),
    grantedBy: uuid().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("course_staff_tenant_course_user_role_uq").on(tenantKey(t.tenantId), t.qualificationId, t.userId, t.role),
    uniqueIndex("course_staff_one_assessor_uq")
      .on(tenantKey(t.tenantId), t.qualificationId)
      .where(sql`${t.role} = 'assessor'`),
    check("course_staff_roles", sql`${t.role} IN ('facilitator', 'assessor', 'moderator')`),
    index("course_staff_course_idx").on(t.qualificationId),
  ],
);

/** Messages already sent about a learner's monthly group, so each goes once (ADR-025). */
export const groupNotices = pgTable(
  "group_notices",
  {
    id: id(),
    tenantId: tenantId(),
    enrolmentId: uuid()
      .notNull()
      .references(() => enrolments.id),
    kind: groupNoticeKind().notNull(),
    sentAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("group_notices_enrolment_kind_uq").on(t.enrolmentId, t.kind)],
);
