/**
 * What a course offers a learner (design.md §14, 2026-12-06): shared by the
 * course card and the course page so both always agree. Pure, no I/O.
 *
 * - Free short course → "enrol" (self-enrol, ADR-022).
 * - Paid short course → "closed": the price shows, but nobody can enrol until
 *   the purchase flow exists; I'm interested instead.
 * - Accredited course (free or paid) → "interest": I'm interested only, never
 *   self-enrolment (2026-11-14, unchanged by ADR-023).
 */

export type CourseOfferInput = {
  kind: "accredited" | "short_course";
  /** Price in cents (rand); null = free. */
  priceCents: number | null;
};

export type CourseOffer = "enrol" | "interest" | "closed";

export function courseOffer(c: CourseOfferInput): CourseOffer {
  if (c.kind !== "short_course") return "interest";
  return isFree(c) ? "enrol" : "closed";
}

/**
 * Can this course be bought (ADR-024)? Any course with a price: paid short
 * courses (enrolled at once) and priced accredited programmes (a paid seat
 * that staff complete). Whether purchases are switched on at all is a
 * server setting (lib/server/orders.ts, purchasesOn).
 */
export function canBuy(c: Pick<CourseOfferInput, "priceCents">): boolean {
  return c.priceCents !== null && c.priceCents > 0;
}

export function isFree(c: Pick<CourseOfferInput, "priceCents">): boolean {
  return c.priceCents === null;
}

/**
 * "Free", "R450" or "R1 250.50" (South African style: space between
 * thousands, cents only when there are any).
 */
export function formatPrice(priceCents: number | null): string {
  if (priceCents === null) return "Free";
  const rands = Math.floor(priceCents / 100);
  const cents = priceCents % 100;
  const whole = String(rands).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return cents === 0
    ? `R${whole}`
    : `R${whole}.${String(cents).padStart(2, "0")}`;
}

/** Longest accredited price note ("Bursaries and SETA funding available"). */
export const PRICE_NOTE_MAX = 160;

/**
 * The price line on cards, the course page and the syllabus (design.md §14,
 * 2026-12-13). Short courses: "Free" or "R450". Accredited programmes: null
 * until an admin sets an amount, never "Free"; "From R18 000" when a note
 * says the price can vary, else "R18 000".
 */
export function priceLabel(c: { kind: "accredited" | "short_course"; priceCents: number | null; priceNote?: string | null }): string | null {
  if (c.kind === "short_course") return formatPrice(c.priceCents);
  if (c.priceCents === null) return null;
  return c.priceNote ? `From ${formatPrice(c.priceCents)}` : formatPrice(c.priceCents);
}

/** Most a course can cost: R1 000 000. */
export const PRICE_MAX_CENTS = 100_000_000;

/**
 * An amount in rand ("450", "450.50", "R 1 250", 450) as cents. 0 or blank
 * means free (null). Returns "invalid" for anything else (negative, more
 * than two decimals, over R1 000 000, not a number).
 */
export function randToCents(raw: unknown): number | null | "invalid" {
  if (raw === undefined || raw === null) return null;
  const text = typeof raw === "number" ? String(raw) : String(raw).trim().replace(/^R\s*/i, "").replace(/[\s\u00a0]/g, "");
  if (text === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return "invalid";
  const [whole, frac = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > PRICE_MAX_CENTS) return "invalid";
  return cents === 0 ? null : cents;
}

/** Public course page (L30) and its cover image (served only for published courses). */
export const coursePath = (id: string) => `/learn/courses/${id}`;
/** `version` (from coverVersion) changes whenever the image does, so caches never go stale. */
export const courseCoverPath = (id: string, version: string) =>
  `/learn/courses/${id}/cover?v=${encodeURIComponent(version)}`;

/** The content hash in a cover's storage key (course-covers/<id>/<hash>.webp). */
export function coverVersion(key: string): string {
  return key.slice(key.lastIndexOf("/") + 1).replace(/\.webp$/, "");
}
