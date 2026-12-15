import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { bytea, createdAt, id, updatedAt } from "./columns";
import {
  enrolmentEndReason,
  enrolmentStatus,
  staffRole,
  textSize,
  themePreference,
  userStatus,
} from "./enums";
import { cohorts } from "./cohorts";

export const users = pgTable(
  "users",
  {
    id: id(),
    displayName: text().notNull(),
    email: text().notNull(),
    status: userStatus().notNull().default("invited"),
    popiaNoticeAcceptedAt: timestamp({ withTimezone: true }),
    popiaNoticeVersion: text(),
    textSize: textSize().notNull().default("m"),
    theme: themePreference().notNull().default("system"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("users_email_lower_uq").on(sql`lower(${t.email})`),
    check(
      "users_popia_version_with_acceptance",
      sql`(${t.popiaNoticeAcceptedAt} IS NULL) = (${t.popiaNoticeVersion} IS NULL)`,
    ),
  ],
);

export const passkeyCredentials = pgTable(
  "passkey_credentials",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // base64url credential id, exactly as WebAuthn responses carry it.
    credentialId: text().notNull(),
    publicKey: bytea().notNull(),
    signCount: bigint({ mode: "number" }).notNull().default(0),
    transports: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    deviceLabel: text().notNull().default("Passkey"),
    deviceType: text(),
    backedUp: boolean().notNull().default(false),
    createdAt: createdAt(),
    lastUsedAt: timestamp({ withTimezone: true }),
    // Revoked passkeys are kept for the audit trail but can never sign in.
    revokedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    unique("passkey_credentials_credential_id_uq").on(t.credentialId),
    index("passkey_credentials_user_idx").on(t.userId),
    check("passkey_credentials_sign_count_nonneg", sql`${t.signCount} >= 0`),
    check(
      "passkey_credentials_label_length",
      sql`char_length(${t.deviceLabel}) BETWEEN 1 AND 60`,
    ),
  ],
);

/** Staff/evaluator roles, scoped per cohort (null cohort = global). */
export const roleGrants = pgTable(
  "role_grants",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: staffRole().notNull(),
    cohortId: uuid().references(() => cohorts.id, { onDelete: "cascade" }),
    expiresAt: timestamp({ withTimezone: true }),
    grantedBy: uuid().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique("role_grants_user_role_cohort_uq")
      .on(t.userId, t.role, t.cohortId)
      .nullsNotDistinct(),
    index("role_grants_user_idx").on(t.userId),
    // SDP admin, super admin and external evaluator are global roles. (Compared
    // as text: the migration that adds super_admin can't use the new enum value.)
    check(
      "role_grants_global_roles_have_no_cohort",
      sql`${t.role}::text NOT IN ('sdp_admin', 'external_evaluator', 'super_admin') OR ${t.cohortId} IS NULL`,
    ),
    // External evaluator access is always time-boxed.
    check(
      "role_grants_evaluator_expires",
      sql`${t.role} <> 'external_evaluator' OR ${t.expiresAt} IS NOT NULL`,
    ),
    // One assessor per cohort (QCTO; design.md §14, 2026-11-08): assessor
    // grants are always for a cohort, and a cohort has at most one.
    check(
      "role_grants_assessor_has_cohort",
      sql`${t.role} <> 'assessor' OR ${t.cohortId} IS NOT NULL`,
    ),
    uniqueIndex("role_grants_one_assessor_per_cohort_uq")
      .on(t.cohortId)
      .where(sql`${t.role} = 'assessor'`),
  ],
);

export const enrolments = pgTable(
  "enrolments",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    cohortId: uuid()
      .notNull()
      .references(() => cohorts.id),
    status: enrolmentStatus().notNull().default("active"),
    enrolledAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    // Set with status "completed" (short courses: when the certificate is issued).
    completedAt: timestamp({ withTimezone: true }),
    // Monthly groups (ADR-025): the learner's facilitator in the group (20 each at most).
    facilitatorId: uuid().references((): AnyPgColumn => users.id),
    // Why a withdrawn enrolment ended (deferred, moved by staff, group closed).
    endedReason: enrolmentEndReason(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("enrolments_user_cohort_uq").on(t.userId, t.cohortId),
    index("enrolments_cohort_facilitator_idx").on(t.cohortId, t.facilitatorId),
    check(
      "enrolments_completed_at_status",
      sql`${t.completedAt} IS NULL OR ${t.status} = 'completed'`,
    ),
    index("enrolments_cohort_idx").on(t.cohortId),
  ],
);
