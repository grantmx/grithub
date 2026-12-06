import { sql } from "drizzle-orm";
import {
  check,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { bytea, createdAt, id, tenantId, tenantKey, updatedAt } from "./columns";
import { learnerIdType } from "./enums";
import { qualifications } from "./curriculum";
import { enrolments, users } from "./people";
import { assessmentAttempts } from "./assessment";

/**
 * GRIT Hub certificates of completion for non-accredited short courses
 * (docs/lms/decisions.md ADR-022). The QCTO certifies accredited
 * qualifications; nothing here applies to them.
 */

/**
 * The name and identity document a short-course learner confirms for their
 * certificate. The number is encrypted (packages/db/src/pii.ts, bound to
 * table "learner_identities", column "id_enc" and the row id) with a blind
 * index for duplicate checks. It is printed on the PDF only, never on the
 * public verify page.
 */
export const learnerIdentities = pgTable(
  "learner_identities",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    fullName: text().notNull(),
    idType: learnerIdType().notNull(),
    idEnc: bytea().notNull(),
    idHash: text().notNull(),
    // ISO 3166-1 alpha-2 country that issued the passport.
    passportCountry: text(),
    confirmedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("learner_identities_tenant_user_uq").on(
      tenantKey(t.tenantId),
      t.userId,
    ),
    check(
      "learner_identities_full_name_length",
      sql`char_length(${t.fullName}) BETWEEN 2 AND 120`,
    ),
    check(
      "learner_identities_passport_country",
      sql`(${t.idType} = 'passport') = (${t.passportCountry} IS NOT NULL)`,
    ),
    check(
      "learner_identities_passport_country_code",
      sql`${t.passportCountry} IS NULL OR ${t.passportCountry} ~ '^[A-Z]{2}$'`,
    ),
  ],
);

/**
 * One certificate per enrolment, issued when the final exam is passed. The
 * number never changes; a reissue (corrected name) bumps the version. Rows
 * are never deleted and only the name/version/reissue columns may change
 * (trigger in migration 0030). The ID number is not copied here: the PDF
 * reads it from learner_identities when it is rendered.
 */
export const certificates = pgTable(
  "certificates",
  {
    id: id(),
    tenantId: tenantId(),
    // e.g. GH-2027-000123 (prefix from the tenant's settings constants).
    number: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id),
    enrolmentId: uuid()
      .notNull()
      .references(() => enrolments.id),
    // The passing final-exam attempt.
    attemptId: uuid()
      .notNull()
      .references(() => assessmentAttempts.id),
    nameOnCertificate: text().notNull(),
    issuedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    version: integer().notNull().default(1),
    reissuedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("certificates_tenant_number_uq").on(
      tenantKey(t.tenantId),
      t.number,
    ),
    uniqueIndex("certificates_enrolment_uq").on(t.enrolmentId),
    check("certificates_version_positive", sql`${t.version} >= 1`),
    check(
      "certificates_reissued_with_version",
      sql`(${t.version} > 1) = (${t.reissuedAt} IS NOT NULL)`,
    ),
    check(
      "certificates_name_length",
      sql`char_length(${t.nameOnCertificate}) BETWEEN 2 AND 120`,
    ),
  ],
);

/** Per-tenant, per-year running number for certificates (allocated with an upsert). */
export const certificateCounters = pgTable(
  "certificate_counters",
  {
    id: id(),
    tenantId: tenantId(),
    year: smallint().notNull(),
    lastNo: integer().notNull().default(0),
  },
  (t) => [
    uniqueIndex("certificate_counters_tenant_year_uq").on(
      tenantKey(t.tenantId),
      t.year,
    ),
    check("certificate_counters_last_no", sql`${t.lastNo} >= 0`),
  ],
);

/**
 * The signatory printed on every certificate (one per tenant), set by an SDP
 * admin. The signature image lives in the private Blob store.
 */
export const certificateSettings = pgTable(
  "certificate_settings",
  {
    id: id(),
    tenantId: tenantId(),
    signatoryName: text().notNull(),
    signatoryTitle: text().notNull(),
    signatureBlobKey: text(),
    updatedBy: uuid().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("certificate_settings_tenant_uq").on(tenantKey(t.tenantId)),
    check(
      "certificate_settings_signatory_length",
      sql`char_length(${t.signatoryName}) BETWEEN 2 AND 120 AND char_length(${t.signatoryTitle}) BETWEEN 2 AND 120`,
    ),
  ],
);
