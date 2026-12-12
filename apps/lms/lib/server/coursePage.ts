import { eq } from "drizzle-orm";
import { qualifications } from "db";
import type { AccessContext } from "@/lib/access";
import { randToCents } from "@/lib/courseOffer";
import { validateMarkdown } from "@/lib/markdown";
import { authorize } from "./auth";
import { writeAudit } from "./audit";
import { PUBLISHER } from "./catalogue";
import type { ServerCtx } from "./context";
import { CoverError, cleanAlt, processCover, storeCover } from "./courseCover";
import { type EvidenceStore, evidenceStore } from "./evidenceStore";

/**
 * Admin → Courses: a course's page fields (ADR-023; design.md §14,
 * 2026-12-06): cover image, overview, (short courses only) price and the
 * coding partner setting (2026-12-11). SDP
 * admins and super admins with a passkey. Every field changed here is marked
 * as edited in the LMS, so later re-imports leave it alone. The audit holds
 * ids and the names of the changed fields only, never the text or image.
 */

export const OVERVIEW_MAX = 20_000;
export const SUBTITLE_MAX = 120;

export class CoursePageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CoursePageError";
  }
}

export type CoursePageInput = {
  qualificationId: string;
  /** Markdown; blank = no overview. */
  overview: string;
  /** One line under the title; blank = none. Left out = unchanged. Counts as an overview edit. */
  subtitle?: string;
  /** Alt text for the current or new cover. */
  coverAlt: string;
  /** A newly chosen image, or null to keep the current one. */
  coverFile: Uint8Array | null;
  removeCover: boolean;
  /** Short courses only: "free", or "paid" with an amount in rand. Ignored for QCTO programmes. */
  price?: { paid: boolean; rand: string };
  /** Fundisa's coding panel on the lessons. Left out = unchanged. */
  codingPartner?: boolean;
};

export type CoursePageField = "cover" | "overview" | "price" | "codingPartner";

export async function saveCoursePage(
  ctx: ServerCtx,
  actor: AccessContext | null,
  input: CoursePageInput,
  deps: { store: EvidenceStore } = { store: evidenceStore() },
): Promise<{ changed: CoursePageField[] }> {
  const admin = await authorize(ctx, actor, PUBLISHER, "admin.saveCoursePage");
  const [course] = await ctx.db
    .select({
      id: qualifications.id,
      kind: qualifications.kind,
      overview: qualifications.overview,
      subtitle: qualifications.subtitle,
      priceCents: qualifications.priceCents,
      codingPartner: qualifications.codingPartner,
      coverBlobKey: qualifications.coverBlobKey,
      coverAlt: qualifications.coverAlt,
    })
    .from(qualifications)
    .where(eq(qualifications.id, input.qualificationId));
  if (!course) throw new CoursePageError("Course not found.");

  // ---- Overview ---------------------------------------------------------------
  const overview = input.overview.replace(/\r\n/g, "\n").trim() || null;
  if (overview && overview.length > OVERVIEW_MAX) {
    throw new CoursePageError(`Keep the overview to ${OVERVIEW_MAX} characters or fewer.`);
  }
  const issue = overview ? validateMarkdown(overview)[0] : undefined;
  if (issue) throw new CoursePageError(`Overview line ${issue.line}: ${issue.message}`);

  // ---- Subtitle -------------------------------------------------------------------
  let subtitle = course.subtitle;
  if (input.subtitle !== undefined) {
    subtitle = input.subtitle.replace(/\s+/g, " ").trim() || null;
    if (subtitle && subtitle.length > SUBTITLE_MAX) {
      throw new CoursePageError(`Keep the subtitle to ${SUBTITLE_MAX} characters or fewer.`);
    }
  }

  // ---- Price (short courses only) ---------------------------------------------
  let priceCents = course.priceCents;
  if (course.kind === "short_course" && input.price) {
    if (!input.price.paid) priceCents = null;
    else {
      const cents = randToCents(input.price.rand);
      if (cents === "invalid" || cents === null) {
        throw new CoursePageError("Enter the price in rand, e.g. 450 or 450.50.");
      }
      priceCents = cents;
    }
  }

  // ---- Cover --------------------------------------------------------------------
  let coverBlobKey = course.coverBlobKey;
  let coverAlt = course.coverAlt;
  try {
    if (input.coverFile && input.coverFile.byteLength > 0) {
      const alt = cleanAlt(input.coverAlt);
      const processed = await processCover(input.coverFile);
      if (deps.store.kind === "none") throw new CoursePageError("Image uploads aren't available right now.");
      coverBlobKey = await storeCover(deps.store, course.id, processed);
      coverAlt = alt;
    } else if (input.removeCover) {
      coverBlobKey = null;
      coverAlt = null;
    } else if (coverBlobKey) {
      coverAlt = cleanAlt(input.coverAlt);
    }
  } catch (e) {
    if (e instanceof CoverError) throw new CoursePageError(e.message);
    throw e;
  }

  const changed: CoursePageField[] = [];
  if (overview !== course.overview || subtitle !== course.subtitle) changed.push("overview");
  if (priceCents !== course.priceCents) changed.push("price");
  const codingPartner = input.codingPartner ?? course.codingPartner;
  if (codingPartner !== course.codingPartner) changed.push("codingPartner");
  if (coverBlobKey !== course.coverBlobKey || coverAlt !== course.coverAlt) changed.push("cover");
  if (changed.length === 0) return { changed };

  const now = ctx.now();
  await ctx.db
    .update(qualifications)
    .set({
      overview,
      subtitle,
      priceCents,
      codingPartner,
      coverBlobKey,
      coverAlt,
      ...(changed.includes("codingPartner") ? { codingPartnerEditedAt: now } : {}),
      ...(changed.includes("overview") ? { overviewEditedAt: now } : {}),
      ...(changed.includes("price") ? { priceEditedAt: now } : {}),
      ...(changed.includes("cover") ? { coverEditedAt: now } : {}),
    })
    .where(eq(qualifications.id, course.id));

  // The old image is removed only after the row points away from it.
  if (course.coverBlobKey && course.coverBlobKey !== coverBlobKey) {
    await deps.store.remove(course.coverBlobKey).catch(() => undefined);
  }

  await writeAudit(ctx, {
    action: "admin.course.page_updated",
    actorId: admin.userId,
    entityType: "qualification",
    entityId: course.id,
    after: {
      changed,
      hasCover: coverBlobKey !== null,
      hasOverview: overview !== null,
      paid: priceCents !== null,
      codingPartner,
    },
  });
  return { changed };
}

/**
 * The stored cover for /courses/:id/cover: published courses for everyone,
 * drafts only for publishers (to preview in Admin → Courses).
 */
export async function coverForRequest(
  ctx: Pick<ServerCtx, "db">,
  qualificationId: string,
  canSeeDrafts: boolean,
): Promise<{ key: string; listed: boolean } | null> {
  const [row] = await ctx.db
    .select({
      key: qualifications.coverBlobKey,
      status: qualifications.status,
      archivedAt: qualifications.archivedAt,
    })
    .from(qualifications)
    .where(eq(qualifications.id, qualificationId));
  if (!row?.key) return null;
  const listed = row.status === "active" && row.archivedAt === null;
  if (!listed && !canSeeDrafts) return null;
  return { key: row.key, listed };
}
