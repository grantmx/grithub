import { randomUUID } from "node:crypto";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import sharp from "sharp";
import {
  type Database,
  assessmentAttempts,
  certificateSettings,
  certificates,
  cohorts,
  enrolments,
  learnerIdentities,
  qualifications,
  users,
} from "db";
import { DEFAULT_TENANT_ID } from "db/tenancy";
import type { AccessContext, Requirement } from "@/lib/access";
import { cleanName } from "@/lib/learnerIdentity";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { EMAIL_BRAND } from "./email";
import { evidenceStore } from "./evidenceStore";
import { identityFor } from "./learnerIdentity";
import { notify } from "./notify";
import { RATE_LIMITS, enforceRateLimit } from "./ratelimit";

/**
 * GRIT Hub certificates of completion for non-accredited short courses
 * (ADR-022; design.md §14, 2026-12-06). Issued automatically, in the same
 * transaction that grades a passing final exam; one per enrolment, numbered
 * GH-YYYY-NNNNNN per tenant and year. The PDF is rendered on demand
 * (certificatePdf.ts) and never stored. Audit payloads hold ids only.
 */

/** Tenant brand for certificates (one place, for tenancy). */
export const CERTIFICATE_BRAND = {
  prefix: "GH",
  issuer: EMAIL_BRAND.orgShortName,
  title: "Certificate of completion",
  disclaimer: "Certificate of completion. This is not a QCTO-accredited qualification.",
  siteUrl: EMAIL_BRAND.siteUrl,
} as const;

/** GH-2027-000123 */
export const CERTIFICATE_NUMBER = /^[A-Z]{2,6}-\d{4}-\d{6}$/;
export const formatCertificateNumber = (prefix: string, year: number, n: number) => `${prefix}-${year}-${String(n).padStart(6, "0")}`;

export const certificatePath = (number: string) => `/certificates/${number}`;
export const certificatePdfPath = (number: string) => `/certificates/${number}/pdf`;
export const verifyPath = (number: string) => `/verify/${number}`;

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export class CertificateError extends Error {
  constructor(
    public readonly code: "not_found" | "invalid",
    message: string,
  ) {
    super(message);
    this.name = "CertificateError";
  }
}

/** Johannesburg year of a moment (certificates are numbered by local year). */
const sastYear = (d: Date) => new Date(d.getTime() + 2 * 3_600_000).getUTCFullYear();

/**
 * Issue the certificate for a passed final exam. Runs inside the grading
 * transaction. Idempotent per enrolment: a second pass returns the first
 * certificate. Also completes the enrolment.
 */
export async function issueCertificateTx(
  tx: Tx,
  input: { enrolmentId: string; attemptId: string; now: Date },
): Promise<{ id: string; number: string; userId: string; courseTitle: string; created: boolean }> {
  const [e] = await tx
    .select({
      userId: enrolments.userId,
      qualificationId: cohorts.qualificationId,
      courseTitle: qualifications.title,
      displayName: users.displayName,
      identityName: learnerIdentities.fullName,
    })
    .from(enrolments)
    .innerJoin(cohorts, eq(cohorts.id, enrolments.cohortId))
    .innerJoin(qualifications, eq(qualifications.id, cohorts.qualificationId))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .leftJoin(learnerIdentities, eq(learnerIdentities.userId, enrolments.userId))
    .where(eq(enrolments.id, input.enrolmentId));
  if (!e) throw new CertificateError("not_found", "Enrolment not found.");

  const [existing] = await tx
    .select({ id: certificates.id, number: certificates.number })
    .from(certificates)
    .where(eq(certificates.enrolmentId, input.enrolmentId));
  if (existing) return { ...existing, userId: e.userId, courseTitle: e.courseTitle, created: false };

  const year = sastYear(input.now);
  // Next number for this tenant and year (the unique index is on coalesce(tenant_id), year).
  const [counter] = await tx.execute<{ last_no: number }>(sql`
    insert into certificate_counters (tenant_id, year, last_no) values (${DEFAULT_TENANT_ID}::uuid, ${year}, 1)
    on conflict (coalesce(tenant_id, ${sql.raw(`'${DEFAULT_TENANT_ID}'::uuid`)}), year)
    do update set last_no = certificate_counters.last_no + 1
    returning last_no`);
  const number = formatCertificateNumber(CERTIFICATE_BRAND.prefix, year, Number(counter!.last_no));
  const [row] = await tx
    .insert(certificates)
    .values({
      tenantId: DEFAULT_TENANT_ID,
      number,
      userId: e.userId,
      qualificationId: e.qualificationId,
      enrolmentId: input.enrolmentId,
      attemptId: input.attemptId,
      nameOnCertificate: cleanName(e.identityName ?? e.displayName),
      issuedAt: input.now,
    })
    .returning({ id: certificates.id });
  await tx
    .update(enrolments)
    .set({ status: "completed", completedAt: input.now })
    .where(eq(enrolments.id, input.enrolmentId));
  return { id: row!.id, number, userId: e.userId, courseTitle: e.courseTitle, created: true };
}

/** After the grading transaction: audit, bell and email (a link, never the PDF). */
export async function announceCertificate(
  ctx: Pick<ServerCtx, "db" | "config" | "now" | "ipHash">,
  cert: { id: string; number: string; userId: string; courseTitle: string },
): Promise<void> {
  await writeAudit(ctx, { action: "certificate.issued", actorId: null, entityType: "certificate", entityId: cert.id, after: { userId: cert.userId } });
  // TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
  await notify(ctx, [cert.userId], {
    kind: "certificate_issued",
    title: `Your certificate for ${cert.courseTitle} is ready`,
    link: certificatePath(cert.number),
    email: {
      subject: `Your ${CERTIFICATE_BRAND.issuer} certificate: ${cert.courseTitle}`,
      lines: [
        `Well done: you passed ${cert.courseTitle}.`,
        `Your certificate of completion (${cert.number}) is ready. Download it from your account at any time.`,
      ],
      cta: "View your certificate",
    },
    essential: true,
  });
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

export type CertificateSummary = {
  id: string;
  number: string;
  courseTitle: string;
  qualificationId: string;
  nameOnCertificate: string;
  issuedAt: Date;
  version: number;
};

const summaryColumns = {
  id: certificates.id,
  number: certificates.number,
  courseTitle: qualifications.title,
  qualificationId: certificates.qualificationId,
  nameOnCertificate: certificates.nameOnCertificate,
  issuedAt: certificates.issuedAt,
  version: certificates.version,
};

/** "My certificates" in the learner's profile. */
export async function listOwnCertificates(ctx: ServerCtx, actor: AccessContext | null): Promise<CertificateSummary[]> {
  const a = await authorize(ctx, actor, { kind: "user" }, "certificate.list");
  return ctx.db
    .select(summaryColumns)
    .from(certificates)
    .innerJoin(qualifications, eq(qualifications.id, certificates.qualificationId))
    .where(eq(certificates.userId, a.userId))
    .orderBy(desc(certificates.issuedAt));
}

/** The learner's certificate for one course, if they have passed it. */
export async function ownCertificateFor(ctx: ServerCtx, actor: AccessContext, qualificationId: string): Promise<CertificateSummary | null> {
  const [c] = await ctx.db
    .select(summaryColumns)
    .from(certificates)
    .innerJoin(qualifications, eq(qualifications.id, certificates.qualificationId))
    .where(and(eq(certificates.userId, actor.userId), eq(certificates.qualificationId, qualificationId)));
  return c ?? null;
}

const STAFF_VIEW: Requirement = { kind: "roles", anyOf: ["sdp_admin"], stepUp: true };

export type CertificateDocument = CertificateSummary & {
  idType: "sa_id" | "passport" | null;
  idNumber: string | null;
  passportCountry: string | null;
  signatory: { name: string; title: string; signatureBlobKey: string | null } | null;
};

/**
 * Everything the PDF shows: the learner's own certificate, or any certificate
 * for an SDP admin (audited). The ID number is decrypted here, only for the PDF.
 */
export async function certificateDocument(ctx: ServerCtx, actor: AccessContext | null, number: string): Promise<CertificateDocument> {
  if (!CERTIFICATE_NUMBER.test(number)) throw new CertificateError("not_found", "Certificate not found.");
  const a = await authorize(ctx, actor, { kind: "user" }, "certificate.view");
  const [c] = await ctx.db
    .select({ ...summaryColumns, userId: certificates.userId })
    .from(certificates)
    .innerJoin(qualifications, eq(qualifications.id, certificates.qualificationId))
    .where(eq(certificates.number, number));
  if (!c) throw new CertificateError("not_found", "Certificate not found.");
  if (c.userId !== a.userId) {
    await authorize(ctx, actor, STAFF_VIEW, "certificate.view.staff");
    await writeAudit(ctx, { action: "certificate.viewed_by_staff", actorId: a.userId, entityType: "certificate", entityId: c.id });
  }
  const identity = await identityFor(ctx, c.userId);
  const [s] = await ctx.db.select().from(certificateSettings).where(eq(certificateSettings.tenantId, DEFAULT_TENANT_ID));
  return {
    id: c.id,
    number: c.number,
    courseTitle: c.courseTitle,
    qualificationId: c.qualificationId,
    nameOnCertificate: c.nameOnCertificate,
    issuedAt: c.issuedAt,
    version: c.version,
    idType: identity?.idType ?? null,
    idNumber: identity?.idNumber ?? null,
    passportCountry: identity?.passportCountry ?? null,
    signatory: s ? { name: s.signatoryName, title: s.signatoryTitle, signatureBlobKey: s.signatureBlobKey } : null,
  };
}

export type Verification = { number: string; name: string; courseTitle: string; issuedAt: Date } | null;

/**
 * Public check of a certificate number (the QR code; design.md L28). Shows
 * the name, course and date only: never the ID number. Rate-limited per IP.
 */
export async function verifyCertificate(ctx: Pick<ServerCtx, "db" | "config" | "ipHash">, number: string): Promise<Verification> {
  await enforceRateLimit(ctx, RATE_LIMITS.certificateVerify, ctx.ipHash);
  const n = number.trim().toUpperCase();
  if (!CERTIFICATE_NUMBER.test(n)) return null;
  const [c] = await ctx.db
    .select({ number: certificates.number, name: certificates.nameOnCertificate, courseTitle: qualifications.title, issuedAt: certificates.issuedAt })
    .from(certificates)
    .innerJoin(qualifications, eq(qualifications.id, certificates.qualificationId))
    .where(eq(certificates.number, n));
  return c ?? null;
}

// ---------------------------------------------------------------------------
// Corrections
// ---------------------------------------------------------------------------

const REISSUER: Requirement = { kind: "roles", anyOf: ["sdp_admin"], stepUp: true };

/** Correct the name on a certificate: same number, version + 1 (design.md §14, 2026-12-06). */
export async function reissueCertificate(ctx: ServerCtx, actor: AccessContext | null, certificateId: string, newName: string): Promise<void> {
  const a = await authorize(ctx, actor, REISSUER, "certificate.reissue");
  const name = cleanName(newName);
  if (name.length < 2 || name.length > 120) throw new CertificateError("invalid", "Enter the corrected name (2 to 120 characters).");
  const [c] = await ctx.db.select().from(certificates).where(eq(certificates.id, certificateId));
  if (!c) throw new CertificateError("not_found", "Certificate not found.");
  if (c.nameOnCertificate === name) throw new CertificateError("invalid", "That is already the name on the certificate.");
  await ctx.db
    .update(certificates)
    .set({ nameOnCertificate: name, version: c.version + 1, reissuedAt: ctx.now() })
    .where(eq(certificates.id, certificateId));
  await writeAudit(ctx, { action: "certificate.reissued", actorId: a.userId, entityType: "certificate", entityId: certificateId, after: { version: c.version + 1 } });
}

/** An enrolment's certificate (staff progress page). */
export async function certificateForEnrolment(ctx: Pick<ServerCtx, "db">, enrolmentId: string): Promise<CertificateSummary | null> {
  const [c] = await ctx.db
    .select(summaryColumns)
    .from(certificates)
    .innerJoin(qualifications, eq(qualifications.id, certificates.qualificationId))
    .where(eq(certificates.enrolmentId, enrolmentId));
  return c ?? null;
}

/**
 * The learner's certificate page (design.md L26, the quiet "Course complete"
 * screen): no ID number, so nothing is decrypted. Owner, or an SDP admin (audited).
 */
export async function certificatePage(
  ctx: ServerCtx,
  actor: AccessContext | null,
  number: string,
): Promise<CertificateSummary & { scorePercent: number | null; mine: boolean }> {
  if (!CERTIFICATE_NUMBER.test(number)) throw new CertificateError("not_found", "Certificate not found.");
  const a = await authorize(ctx, actor, { kind: "user" }, "certificate.view");
  const [c] = await ctx.db
    .select({ ...summaryColumns, userId: certificates.userId, raw: assessmentAttempts.scoreRaw, max: assessmentAttempts.scoreMax })
    .from(certificates)
    .innerJoin(qualifications, eq(qualifications.id, certificates.qualificationId))
    .innerJoin(assessmentAttempts, eq(assessmentAttempts.id, certificates.attemptId))
    .where(eq(certificates.number, number));
  if (!c) throw new CertificateError("not_found", "Certificate not found.");
  const mine = c.userId === a.userId;
  if (!mine) {
    await authorize(ctx, actor, STAFF_VIEW, "certificate.view.staff");
    await writeAudit(ctx, { action: "certificate.viewed_by_staff", actorId: a.userId, entityType: "certificate", entityId: c.id });
  }
  return {
    id: c.id,
    number: c.number,
    courseTitle: c.courseTitle,
    qualificationId: c.qualificationId,
    nameOnCertificate: c.nameOnCertificate,
    issuedAt: c.issuedAt,
    version: c.version,
    scorePercent: c.max ? Math.floor(((c.raw ?? 0) * 100) / c.max) : null,
    mine,
  };
}

// ---------------------------------------------------------------------------
// Admin → Certificates (design.md §14, 2026-12-06)
// ---------------------------------------------------------------------------

const ADMIN: Requirement = { kind: "roles", anyOf: ["sdp_admin"], stepUp: true };
/** Largest signature upload (server actions are capped at 1 MB). */
export const MAX_SIGNATURE_BYTES = 500_000;

export type CertificateSettingsView = { signatoryName: string; signatoryTitle: string; hasSignature: boolean } | null;

export async function getCertificateSettings(ctx: ServerCtx, actor: AccessContext | null): Promise<CertificateSettingsView> {
  await authorize(ctx, actor, ADMIN, "certificate.settings.view");
  const [s] = await ctx.db.select().from(certificateSettings).where(eq(certificateSettings.tenantId, DEFAULT_TENANT_ID));
  return s ? { signatoryName: s.signatoryName, signatoryTitle: s.signatoryTitle, hasSignature: s.signatureBlobKey !== null } : null;
}

/** The stored signature image (admin preview). */
export async function signatureImage(ctx: ServerCtx, actor: AccessContext | null): Promise<Uint8Array | null> {
  await authorize(ctx, actor, ADMIN, "certificate.settings.view");
  const [s] = await ctx.db.select().from(certificateSettings).where(eq(certificateSettings.tenantId, DEFAULT_TENANT_ID));
  return s?.signatureBlobKey ? evidenceStore().read(s.signatureBlobKey) : null;
}

/**
 * Save the signatory. A new signature (PNG or JPEG) is checked, flattened to
 * a PNG at most 800 × 300 and kept in the private store; the old one is removed.
 */
export async function saveCertificateSettings(
  ctx: ServerCtx,
  actor: AccessContext | null,
  input: { signatoryName: string; signatoryTitle: string; signature: Uint8Array | null; removeSignature: boolean },
): Promise<void> {
  const a = await authorize(ctx, actor, ADMIN, "certificate.settings.save");
  const name = cleanName(input.signatoryName);
  const title = cleanName(input.signatoryTitle);
  if (name.length < 2 || name.length > 120) throw new CertificateError("invalid", "Enter the signatory's name.");
  if (title.length < 2 || title.length > 120) throw new CertificateError("invalid", "Enter the signatory's title, e.g. Hub Manager.");
  const [current] = await ctx.db.select().from(certificateSettings).where(eq(certificateSettings.tenantId, DEFAULT_TENANT_ID));
  let key = input.removeSignature ? null : (current?.signatureBlobKey ?? null);
  if (input.signature && input.signature.byteLength > 0) {
    if (input.signature.byteLength > MAX_SIGNATURE_BYTES) throw new CertificateError("invalid", "The signature image must be under 500 KB.");
    const b = input.signature;
    const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    if (!png && !jpeg) throw new CertificateError("invalid", "Upload the signature as a PNG or JPEG image.");
    let clean: Buffer;
    try {
      clean = await sharp(Buffer.from(b)).resize({ width: 800, height: 300, fit: "inside", withoutEnlargement: true }).png().toBuffer();
    } catch {
      throw new CertificateError("invalid", "That image can't be read. Try another PNG or JPEG.");
    }
    key = `certificate-signatures/${randomUUID()}.png`;
    await evidenceStore().put(key, new Uint8Array(clean), "image/png");
  }
  const fields = { signatoryName: name, signatoryTitle: title, signatureBlobKey: key, updatedBy: a.userId };
  if (current) await ctx.db.update(certificateSettings).set(fields).where(eq(certificateSettings.id, current.id));
  else await ctx.db.insert(certificateSettings).values({ ...fields, tenantId: DEFAULT_TENANT_ID });
  if (current?.signatureBlobKey && current.signatureBlobKey !== key) await evidenceStore().remove(current.signatureBlobKey).catch(() => {});
  await writeAudit(ctx, { action: "certificate.settings.saved", actorId: a.userId, entityType: "certificate_settings", entityId: current?.id ?? null, after: { signature: key !== null } });
}

export type AdminCertificateRow = CertificateSummary & { learnerName: string; enrolmentId: string };

/** Issued certificates, newest first; search by number, name on the certificate or course. */
export async function listCertificatesForAdmin(ctx: ServerCtx, actor: AccessContext | null, q = "", limit = 100): Promise<AdminCertificateRow[]> {
  await authorize(ctx, actor, ADMIN, "certificate.list.admin");
  const term = q.trim().slice(0, 100);
  const like = `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  return ctx.db
    .select({ ...summaryColumns, learnerName: users.displayName, enrolmentId: certificates.enrolmentId })
    .from(certificates)
    .innerJoin(qualifications, eq(qualifications.id, certificates.qualificationId))
    .innerJoin(users, eq(users.id, certificates.userId))
    .where(term ? or(ilike(certificates.number, like), ilike(certificates.nameOnCertificate, like), ilike(qualifications.title, like)) : undefined)
    .orderBy(desc(certificates.issuedAt))
    .limit(limit);
}
