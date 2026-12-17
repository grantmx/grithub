import { eq } from "drizzle-orm";
import { qualifications } from "db";
import type { AccessContext } from "@/lib/access";
import { PRICE_NOTE_MAX, randToCents } from "@/lib/courseOffer";
import { WELCOME_MAX, cleanWelcomeScript } from "@/lib/courseWelcome";
import { validateMarkdown } from "@/lib/markdown";
import { authorize } from "./auth";
import { writeAudit } from "./audit";
import { PUBLISHER } from "./catalogue";
import type { ServerCtx } from "./context";
import { CoverError, cleanAlt, processCover, storeCover } from "./courseCover";
import { type SpeechEngine, SpeechError, elevenLabsEngine } from "./elevenlabs";
import { type EvidenceStore, evidenceStore } from "./evidenceStore";
import { recordWelcome } from "./courseWelcome";

/**
 * Admin → Courses: a course's page fields (ADR-023; design.md §14,
 * 2026-12-06): cover image, overview, price (accredited programmes also a
 * price note, 2026-12-13) and the coding partner setting (2026-12-11). SDP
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
  /**
   * Markdown; blank = no overview. Left out = unchanged (the Fundisa panel
   * saves on its own, design.md §14, 2026-12-17).
   */
  overview?: string;
  /** One line under the title; blank = none. Left out = unchanged. Counts as an overview edit. */
  subtitle?: string;
  /** Alt text for the current or new cover. Left out (with no new file) = unchanged. */
  coverAlt?: string;
  /** A newly chosen image, or null to keep the current one. */
  coverFile: Uint8Array | null;
  removeCover: boolean;
  /**
   * Short courses: "free", or "paid" with an amount in rand. Accredited
   * programmes (design.md §14, 2026-12-13): an amount (blank = no price
   * shown, never "Free") and an optional note saying how it can vary;
   * `paid` is ignored. Left out = unchanged.
   */
  price?: { paid: boolean; rand: string; note?: string };
  /** Fundisa's coding panel on the lessons. Left out = unchanged. */
  codingPartner?: boolean;
  /** Fundisa's welcome script (design.md §14, 2026-12-13); blank = no welcome. Left out = unchanged. */
  welcomeScript?: string;
};

export type CoursePageField = "cover" | "overview" | "price" | "codingPartner" | "welcome";

export async function saveCoursePage(
  ctx: ServerCtx,
  actor: AccessContext | null,
  input: CoursePageInput,
  deps: { store: EvidenceStore; engine?: SpeechEngine | null } = { store: evidenceStore() },
): Promise<{ changed: CoursePageField[] }> {
  const admin = await authorize(ctx, actor, PUBLISHER, "admin.saveCoursePage");
  const [course] = await ctx.db
    .select({
      id: qualifications.id,
      kind: qualifications.kind,
      overview: qualifications.overview,
      subtitle: qualifications.subtitle,
      priceCents: qualifications.priceCents,
      priceNote: qualifications.priceNote,
      codingPartner: qualifications.codingPartner,
      coverBlobKey: qualifications.coverBlobKey,
      coverAlt: qualifications.coverAlt,
      welcomeScript: qualifications.welcomeScript,
      welcomeAudioKey: qualifications.welcomeAudioKey,
      welcomeAudioSeconds: qualifications.welcomeAudioSeconds,
    })
    .from(qualifications)
    .where(eq(qualifications.id, input.qualificationId));
  if (!course) throw new CoursePageError("Course not found.");

  // ---- Overview ---------------------------------------------------------------
  const overview =
    input.overview === undefined ? course.overview : input.overview.replace(/\r\n/g, "\n").trim() || null;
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

  // ---- Price ----------------------------------------------------------------------
  let priceCents = course.priceCents;
  let priceNote = course.priceNote;
  if (course.kind === "accredited" && input.price) {
    const cents = randToCents(input.price.rand);
    if (cents === "invalid") throw new CoursePageError("Enter the price in rand, e.g. 18000 or 18000.50.");
    priceNote = (input.price.note ?? "").replace(/\s+/g, " ").trim() || null;
    if (priceNote && priceNote.length > PRICE_NOTE_MAX) {
      throw new CoursePageError(`Keep the price note to ${PRICE_NOTE_MAX} characters or fewer.`);
    }
    if (priceNote && cents === null) throw new CoursePageError("Enter the price the note goes with, or clear the note.");
    priceCents = cents;
  } else if (course.kind === "short_course" && input.price) {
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
    } else if (coverBlobKey && input.coverAlt !== undefined) {
      coverAlt = cleanAlt(input.coverAlt);
    }
  } catch (e) {
    if (e instanceof CoverError) throw new CoursePageError(e.message);
    throw e;
  }

  // ---- Fundisa's welcome (recorded now, so the admin can listen straight away) ----
  let welcomeScript = course.welcomeScript;
  let welcomeAudioKey = course.welcomeAudioKey;
  let welcomeAudioSeconds = course.welcomeAudioSeconds;
  if (input.welcomeScript !== undefined) {
    const script = cleanWelcomeScript(input.welcomeScript) || null;
    if (script && script.length > WELCOME_MAX) {
      throw new CoursePageError(`Keep Fundisa's welcome to ${WELCOME_MAX} characters or fewer.`);
    }
    if (script !== course.welcomeScript || (script && !course.welcomeAudioKey)) {
      welcomeScript = script;
      if (!script) {
        welcomeAudioKey = null;
        welcomeAudioSeconds = null;
      } else {
        try {
          const rec = await recordWelcome({ engine: deps.engine === undefined ? elevenLabsEngine() : deps.engine, store: deps.store }, course.id, script);
          welcomeAudioKey = rec.key;
          welcomeAudioSeconds = rec.seconds;
        } catch (e) {
          if (e instanceof SpeechError && e.code === "not_configured") {
            throw new CoursePageError("Fundisa's voice isn't set up on this server, so the welcome wasn't saved.");
          }
          // Nothing is saved: the admin's text stays in the form to try again.
          throw new CoursePageError("Fundisa couldn't record the welcome just now, so nothing was saved. Please try again.");
        }
      }
    }
  }

  const changed: CoursePageField[] = [];
  if (overview !== course.overview || subtitle !== course.subtitle) changed.push("overview");
  if (priceCents !== course.priceCents || priceNote !== course.priceNote) changed.push("price");
  const codingPartner = input.codingPartner ?? course.codingPartner;
  if (codingPartner !== course.codingPartner) changed.push("codingPartner");
  if (coverBlobKey !== course.coverBlobKey || coverAlt !== course.coverAlt) changed.push("cover");
  if (welcomeScript !== course.welcomeScript || welcomeAudioKey !== course.welcomeAudioKey) changed.push("welcome");
  if (changed.length === 0) return { changed };

  const now = ctx.now();
  await ctx.db
    .update(qualifications)
    .set({
      overview,
      subtitle,
      priceCents,
      priceNote,
      codingPartner,
      coverBlobKey,
      welcomeScript,
      welcomeAudioKey,
      welcomeAudioSeconds,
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
  if (course.welcomeAudioKey && course.welcomeAudioKey !== welcomeAudioKey) {
    await deps.store.remove(course.welcomeAudioKey).catch(() => undefined);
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
      hasPriceNote: priceNote !== null,
      // Length only, never the words.
      welcomeCharacters: welcomeScript?.length ?? 0,
      codingPartner,
    },
  });
  return { changed };
}

/**
 * The stored cover for /learn/courses/:id/cover: published courses for everyone,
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
