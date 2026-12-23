import { and, desc, eq, isNull } from "drizzle-orm";
import { complianceDocuments, curriculumReferences, learnerGuides, qualifications, users } from "db";
import { DOCUMENT_FILE_MAX_BYTES, DOCUMENT_FILE_TYPES, documentFilePrefix, documentFileProblem } from "@/lib/documentFiles";
import { cleanFileName, contentMatchesType } from "@/lib/evidenceRules";
import type { AccessContext, Requirement } from "@/lib/access";
import { MANUAL_ITEMS } from "@/lib/form5";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { sha256Hex } from "./crypto";
import { CommsError } from "./comms";
import { SIGNED_URL_TTL_MS, evidenceStore } from "./evidenceStore";
import { LearningError, requireEnrolment } from "./learning";
import { RATE_LIMITS, enforceRateLimit } from "./ratelimit";

/**
 * Form 5 evidence held outside the LMS (design.md §14, 2026-11-09):
 * references to licences and contracts, the curriculum reference confirming
 * there is no workplace module (4.4), and the learner guide PDF per
 * qualification. Since 2026-12-22 each manual document also carries its own
 * file (PDF, photo, Word or Excel; private storage, access-checked, audited),
 * and a manual row is Ready only once the file is attached.
 * Recording a new reference archives the previous one and keeps its file.
 */

const ADMIN: Requirement = { kind: "roles", anyOf: ["sdp_admin"], stepUp: true };
const VIEW: Requirement = { kind: "roles", anyOf: ["sdp_admin", "external_evaluator"], stepUp: false };

export const GUIDE_MAX_BYTES = 50 * 1024 * 1024;
export const guidePrefix = (qualificationId: string) => `guides/${qualificationId}/`;

type Ctx = ServerCtx;
const clip = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const isoDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime());

// --- Manual documents (references only) ------------------------------------

export async function recordDocument(
  ctx: Ctx,
  actor: AccessContext | null,
  input: { itemCode: string; title: string; issuer: string; location: string; validUntil: string; notes: string },
): Promise<void> {
  const a = await authorize(ctx, actor, ADMIN, "compliance.recordDocument");
  if (!(input.itemCode in MANUAL_ITEMS)) throw new CommsError("invalid", "That item doesn't take a document reference.");
  const title = clip(input.title, 200);
  const location = clip(input.location, 300);
  if (!title) throw new CommsError("invalid", "Give the document a title.");
  if (!location) throw new CommsError("invalid", "Say where the document is kept.");
  const validUntil = clip(input.validUntil, 10) || null;
  if (validUntil && !isoDate(validUntil)) throw new CommsError("invalid", "Valid-until must be a date.");
  await ctx.db.transaction(async (tx) => {
    const [previous] = await tx
      .select(fileColumns)
      .from(complianceDocuments)
      .where(and(eq(complianceDocuments.itemCode, input.itemCode), isNull(complianceDocuments.archivedAt)));
    await tx
      .update(complianceDocuments)
      .set({ archivedAt: ctx.now() })
      .where(and(eq(complianceDocuments.itemCode, input.itemCode), isNull(complianceDocuments.archivedAt)));
    await tx.insert(complianceDocuments).values({
      itemCode: input.itemCode,
      title,
      issuer: clip(input.issuer, 200),
      location,
      validUntil,
      notes: clip(input.notes, 2000),
      // Editing the reference never loses the attached file.
      ...(previous ?? {}),
      recordedBy: a.userId,
    });
  });
  await writeAudit(ctx, {
    action: "compliance.document.recorded",
    actorId: a.userId,
    entityType: "compliance_document",
    after: { itemCode: input.itemCode, hasExpiry: Boolean(validUntil) },
  });
}

export type DocumentFile = { name: string; contentType: string; sizeBytes: number; sha256: string };

export type DocumentRef = {
  itemCode: string;
  file: DocumentFile | null;
  title: string;
  issuer: string;
  location: string;
  validUntil: string | null;
  notes: string;
  recordedBy: string;
  createdAt: Date;
};

export async function currentDocuments(ctx: Pick<ServerCtx, "db">): Promise<Map<string, DocumentRef>> {
  const rows = await ctx.db
    .select({
      itemCode: complianceDocuments.itemCode,
      fileName: complianceDocuments.fileName,
      fileContentType: complianceDocuments.fileContentType,
      fileSizeBytes: complianceDocuments.fileSizeBytes,
      fileSha256: complianceDocuments.fileSha256,
      title: complianceDocuments.title,
      issuer: complianceDocuments.issuer,
      location: complianceDocuments.location,
      validUntil: complianceDocuments.validUntil,
      notes: complianceDocuments.notes,
      recordedBy: users.displayName,
      createdAt: complianceDocuments.createdAt,
    })
    .from(complianceDocuments)
    .innerJoin(users, eq(users.id, complianceDocuments.recordedBy))
    .where(isNull(complianceDocuments.archivedAt));
  return new Map(
    rows.map(({ fileName, fileContentType, fileSizeBytes, fileSha256, ...r }) => [
      r.itemCode,
      {
        ...r,
        file:
          fileName && fileContentType && fileSizeBytes && fileSha256
            ? { name: fileName, contentType: fileContentType, sizeBytes: fileSizeBytes, sha256: fileSha256 }
            : null,
      },
    ]),
  );
}

// --- Manual document file (uploaded; private) ------------------------------------

const fileColumns = {
  filePathname: complianceDocuments.filePathname,
  fileName: complianceDocuments.fileName,
  fileContentType: complianceDocuments.fileContentType,
  fileSizeBytes: complianceDocuments.fileSizeBytes,
  fileSha256: complianceDocuments.fileSha256,
};

const checkItem = (itemCode: string) => {
  if (!(itemCode in MANUAL_ITEMS)) throw new CommsError("invalid", "That item doesn't take a document.");
};
const pathOk = (itemCode: string, pathname: string) => pathname.startsWith(documentFilePrefix(itemCode)) && !pathname.includes("..");

/** Constraints for a direct client upload of a manual document's file (Vercel Blob handleUpload). */
export async function documentUploadPolicy(ctx: Ctx, actor: AccessContext | null, itemCode: string, pathname: string) {
  const a = await authorize(ctx, actor, ADMIN, "compliance.documentUpload");
  await enforceRateLimit(ctx, RATE_LIMITS.evidenceUpload, a.userId);
  if (evidenceStore().kind === "none") throw new CommsError("invalid", "Uploads aren't available right now.");
  checkItem(itemCode);
  if (!pathOk(itemCode, pathname)) throw new CommsError("invalid", "Upload path not allowed.");
  return {
    allowedContentTypes: [...DOCUMENT_FILE_TYPES],
    maximumSizeInBytes: DOCUMENT_FILE_MAX_BYTES,
    addRandomSuffix: true,
    validUntil: ctx.now().getTime() + 15 * 60 * 1000,
  };
}

/**
 * After the direct upload: verify the type, size and first bytes, checksum it
 * and attach it to the item's current document. With no reference yet, one is
 * created from the item's name (the admin can refine it in "Record document
 * reference"). Any earlier file is deleted from storage.
 */
export async function confirmDocumentFile(
  ctx: Ctx,
  actor: AccessContext | null,
  input: { itemCode: string; pathname: string; fileName: string },
): Promise<void> {
  const a = await authorize(ctx, actor, ADMIN, "compliance.documentConfirm");
  checkItem(input.itemCode);
  if (!pathOk(input.itemCode, input.pathname)) throw new CommsError("invalid", "Upload path not allowed.");
  const store = evidenceStore();
  const reject = async (reason: string, message: string) => {
    await store.remove(input.pathname);
    await writeAudit(ctx, { action: "compliance.document.file_rejected", actorId: a.userId, entityType: "compliance_document", after: { itemCode: input.itemCode, reason } });
    throw new CommsError("invalid", message);
  };
  const obj = await store.head(input.pathname);
  if (!obj) throw new CommsError("invalid", "The upload didn't finish. Please try again.");
  const name = cleanFileName(clip(input.fileName, 200)) || "document";
  const problem = documentFileProblem(name, obj.contentType, obj.size);
  if (problem) return reject(DOCUMENT_FILE_TYPES.includes(obj.contentType) ? "size_or_name" : "type", problem);
  const bytes = await store.read(input.pathname);
  if (!bytes || !contentMatchesType(bytes, obj.contentType)) return reject("content", "That file's contents don't match its type.");
  const sha256 = sha256Hex(bytes);
  const file = { filePathname: input.pathname, fileName: name, fileContentType: obj.contentType, fileSizeBytes: bytes.byteLength, fileSha256: sha256 };
  const replaced = await ctx.db.transaction(async (tx) => {
    const [current] = await tx
      .select({ id: complianceDocuments.id, old: complianceDocuments.filePathname })
      .from(complianceDocuments)
      .where(and(eq(complianceDocuments.itemCode, input.itemCode), isNull(complianceDocuments.archivedAt)));
    if (current) {
      await tx.update(complianceDocuments).set(file).where(eq(complianceDocuments.id, current.id));
      return current.old;
    }
    await tx.insert(complianceDocuments).values({
      itemCode: input.itemCode,
      title: MANUAL_ITEMS[input.itemCode]!,
      location: "Attached file (private storage in the LMS)",
      ...file,
      recordedBy: a.userId,
    });
    return null;
  });
  if (replaced && replaced !== input.pathname) await store.remove(replaced);
  await writeAudit(ctx, {
    action: "compliance.document.file_attached",
    actorId: a.userId,
    entityType: "compliance_document",
    after: { itemCode: input.itemCode, bytes: bytes.byteLength, sha256 },
  });
}

/** Remove the attached file (the reference stays; the row goes back to "Manual document needed"). */
export async function removeDocumentFile(ctx: Ctx, actor: AccessContext | null, itemCode: string): Promise<void> {
  const a = await authorize(ctx, actor, ADMIN, "compliance.documentFileRemove");
  checkItem(itemCode);
  const old = await ctx.db.transaction(async (tx) => {
    const [current] = await tx
      .select({ id: complianceDocuments.id, old: complianceDocuments.filePathname })
      .from(complianceDocuments)
      .where(and(eq(complianceDocuments.itemCode, itemCode), isNull(complianceDocuments.archivedAt)));
    if (!current?.old) throw new CommsError("not_found", "There is no file attached to remove.");
    await tx
      .update(complianceDocuments)
      .set({ filePathname: null, fileName: null, fileContentType: null, fileSizeBytes: null, fileSha256: null })
      .where(eq(complianceDocuments.id, current.id));
    return current.old;
  });
  await evidenceStore().remove(old);
  await writeAudit(ctx, { action: "compliance.document.file_removed", actorId: a.userId, entityType: "compliance_document", after: { itemCode } });
}

/** A 5-minute signed link to the item's attached file, for SDP admins and evaluators; every view is audited. */
export async function documentFileUrl(ctx: Ctx, actor: AccessContext | null, itemCode: string): Promise<string> {
  const a = await authorize(ctx, actor, VIEW, "compliance.documentFileView");
  await enforceRateLimit(ctx, RATE_LIMITS.evidenceView, a.userId);
  checkItem(itemCode);
  const [row] = await ctx.db
    .select({ id: complianceDocuments.id, path: complianceDocuments.filePathname })
    .from(complianceDocuments)
    .where(and(eq(complianceDocuments.itemCode, itemCode), isNull(complianceDocuments.archivedAt)));
  if (!row?.path) throw new CommsError("not_found", "No file has been attached to this document.");
  await writeAudit(ctx, { action: "compliance.document.file_viewed", actorId: a.userId, entityType: "compliance_document", entityId: row.id });
  return evidenceStore().signedGetUrl(row.path, SIGNED_URL_TTL_MS);
}

// --- Curriculum reference (4.4) ------------------------------------------------

export async function recordCurriculumReference(
  ctx: Ctx,
  actor: AccessContext | null,
  input: { qualificationId: string; documentTitle: string; curriculumCode: string; version: string; location: string; note: string },
): Promise<void> {
  const a = await authorize(ctx, actor, ADMIN, "compliance.curriculumReference");
  const [q] = await ctx.db.select({ id: qualifications.id }).from(qualifications).where(eq(qualifications.id, input.qualificationId));
  if (!q) throw new CommsError("not_found", "Qualification not found.");
  const v = {
    documentTitle: clip(input.documentTitle, 200),
    curriculumCode: clip(input.curriculumCode, 60),
    version: clip(input.version, 40),
    location: clip(input.location, 200),
    note: clip(input.note, 1000),
  };
  if (!v.documentTitle || !v.curriculumCode || !v.version || !v.location)
    throw new CommsError("invalid", "Fill in the document title, curriculum code, version and page or section.");
  await ctx.db.transaction(async (tx) => {
    await tx
      .update(curriculumReferences)
      .set({ archivedAt: ctx.now() })
      .where(and(eq(curriculumReferences.qualificationId, input.qualificationId), isNull(curriculumReferences.archivedAt)));
    await tx.insert(curriculumReferences).values({ qualificationId: input.qualificationId, ...v, recordedBy: a.userId });
  });
  await writeAudit(ctx, {
    action: "compliance.curriculum_reference.recorded",
    actorId: a.userId,
    entityType: "qualification",
    entityId: input.qualificationId,
  });
}

export async function currentCurriculumReference(ctx: Pick<ServerCtx, "db">, qualificationId: string) {
  const [row] = await ctx.db
    .select({
      documentTitle: curriculumReferences.documentTitle,
      curriculumCode: curriculumReferences.curriculumCode,
      version: curriculumReferences.version,
      location: curriculumReferences.location,
      note: curriculumReferences.note,
      recordedBy: users.displayName,
      createdAt: curriculumReferences.createdAt,
    })
    .from(curriculumReferences)
    .innerJoin(users, eq(users.id, curriculumReferences.recordedBy))
    .where(and(eq(curriculumReferences.qualificationId, qualificationId), isNull(curriculumReferences.archivedAt)));
  return row ?? null;
}

// --- Learner guide (uploaded PDF) -------------------------------------------------

/** Constraints for a direct client upload of a learner guide (Vercel Blob handleUpload). */
export async function guideUploadPolicy(ctx: Ctx, actor: AccessContext | null, qualificationId: string, pathname: string) {
  const a = await authorize(ctx, actor, ADMIN, "compliance.guideUpload");
  await enforceRateLimit(ctx, RATE_LIMITS.evidenceUpload, a.userId);
  if (evidenceStore().kind === "none") throw new CommsError("invalid", "Uploads aren't available right now.");
  const [q] = await ctx.db.select({ id: qualifications.id }).from(qualifications).where(eq(qualifications.id, qualificationId));
  if (!q) throw new CommsError("not_found", "Qualification not found.");
  if (!pathname.startsWith(guidePrefix(qualificationId)) || pathname.includes("..")) throw new CommsError("invalid", "Upload path not allowed.");
  return {
    allowedContentTypes: ["application/pdf"],
    maximumSizeInBytes: GUIDE_MAX_BYTES,
    addRandomSuffix: true,
    validUntil: ctx.now().getTime() + 15 * 60 * 1000,
  };
}

/** After the direct upload: verify (PDF, size, magic bytes), checksum, and make it the current guide. */
export async function confirmGuideUpload(
  ctx: Ctx,
  actor: AccessContext | null,
  input: { qualificationId: string; pathname: string; title: string; version: string; issuedOn: string },
): Promise<void> {
  const a = await authorize(ctx, actor, ADMIN, "compliance.guideConfirm");
  const store = evidenceStore();
  if (!input.pathname.startsWith(guidePrefix(input.qualificationId)) || input.pathname.includes(".."))
    throw new CommsError("invalid", "Upload path not allowed.");
  const reject = async (reason: string, message: string) => {
    await store.remove(input.pathname);
    await writeAudit(ctx, { action: "compliance.guide.rejected", actorId: a.userId, entityType: "qualification", entityId: input.qualificationId, after: { reason } });
    throw new CommsError("invalid", message);
  };
  const title = clip(input.title, 200);
  const version = clip(input.version, 40);
  if (!title || !version || !isoDate(input.issuedOn)) return reject("details", "Give the guide a title, version and issue date.");
  const obj = await store.head(input.pathname);
  if (!obj) throw new CommsError("invalid", "The upload didn't finish. Please try again.");
  if (obj.contentType !== "application/pdf" || obj.size > GUIDE_MAX_BYTES || obj.size === 0)
    return reject("type_or_size", "The learner guide must be a PDF of up to 50 MB.");
  const bytes = await store.read(input.pathname);
  if (!bytes || new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return reject("not_pdf", "That file isn't a PDF.");
  await ctx.db.transaction(async (tx) => {
    await tx
      .update(learnerGuides)
      .set({ archivedAt: ctx.now() })
      .where(and(eq(learnerGuides.qualificationId, input.qualificationId), isNull(learnerGuides.archivedAt)));
    await tx.insert(learnerGuides).values({
      qualificationId: input.qualificationId,
      title,
      version,
      issuedOn: input.issuedOn,
      storagePathname: input.pathname,
      sizeBytes: bytes.byteLength,
      sha256: sha256Hex(bytes),
      uploadedBy: a.userId,
    });
  });
  await writeAudit(ctx, {
    action: "compliance.guide.uploaded",
    actorId: a.userId,
    entityType: "qualification",
    entityId: input.qualificationId,
    after: { bytes: bytes.byteLength, sha256: sha256Hex(bytes) },
  });
}

export async function currentGuide(ctx: Pick<ServerCtx, "db">, qualificationId: string) {
  const [row] = await ctx.db
    .select({
      id: learnerGuides.id,
      title: learnerGuides.title,
      version: learnerGuides.version,
      issuedOn: learnerGuides.issuedOn,
      sizeBytes: learnerGuides.sizeBytes,
      sha256: learnerGuides.sha256,
      storagePathname: learnerGuides.storagePathname,
      uploadedBy: users.displayName,
      createdAt: learnerGuides.createdAt,
    })
    .from(learnerGuides)
    .innerJoin(users, eq(users.id, learnerGuides.uploadedBy))
    .where(and(eq(learnerGuides.qualificationId, qualificationId), isNull(learnerGuides.archivedAt)))
    .orderBy(desc(learnerGuides.createdAt))
    .limit(1);
  return row ?? null;
}

/** A 5-minute signed link to the current guide, for SDP admins and evaluators; every view is audited. */
export async function guideUrl(ctx: Ctx, actor: AccessContext | null, qualificationId: string): Promise<string> {
  const a = await authorize(ctx, actor, VIEW, "compliance.guideView");
  await enforceRateLimit(ctx, RATE_LIMITS.evidenceView, a.userId);
  const g = await currentGuide(ctx, qualificationId);
  if (!g) throw new CommsError("not_found", "No learner guide has been uploaded for this qualification.");
  await writeAudit(ctx, { action: "compliance.guide.viewed", actorId: a.userId, entityType: "learner_guide", entityId: g.id });
  return evidenceStore().signedGetUrl(g.storagePathname, SIGNED_URL_TTL_MS);
}

/**
 * A 5-minute signed download link to the current learner guide for a learner
 * enrolled in the programme (2026-12-23). The same PDF is the Form 5 coverage
 * evidence (4.2.2, 4.3.2); learners get it from the programme card and page.
 * Not audited per download (like library opens): ids only, never logged with
 * personal data. A closed group that did not complete has no access.
 */
export async function learnerGuideUrl(ctx: Ctx, actor: AccessContext | null, qualificationId: string): Promise<string> {
  const a = await authorize(ctx, actor, { kind: "user" }, "learner.guideDownload");
  await enforceRateLimit(ctx, RATE_LIMITS.learnerGuideOpen, a.userId);
  const { access } = await requireEnrolment(ctx, a, qualificationId, { kind: "outline" });
  if (access.phase === "closed" && !access.completed) throw new LearningError("group_closed", "Your group has closed.", qualificationId);
  const g = await currentGuide(ctx, qualificationId);
  if (!g) throw new CommsError("not_found", "No learner guide has been uploaded for this programme.");
  return evidenceStore().signedGetUrl(g.storagePathname, SIGNED_URL_TTL_MS, { download: true });
}
