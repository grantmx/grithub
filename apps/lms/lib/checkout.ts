/**
 * Buying for others (phase 3 of docs/lms/bundles-and-payments.md; design.md
 * §14, 2026-12-13). Pure rules for the "Who is it for?" page and the order it
 * creates: no I/O.
 *
 * - Up to MAX_PLACES people per order, each a name and an email.
 * - A row with the buyer's own account email is the buyer.
 * - The buyer pays only for courses they don't have yet; everyone else pays
 *   the full price of every course (whether they already have one is only
 *   known, privately, when they claim it).
 * - One order line per course: quantity = the buyer (if included) + others.
 */

export const MAX_PLACES = 20;
export const PERSON_NAME_MAX = 120;
export const PERSON_EMAIL_MAX = 254;
/** "Company name for the receipt" (phase 4), optional. */
export const RECEIPT_COMPANY_MAX = 200;

export type Person = { name: string; email: string };

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const validEmail = (email: string) =>
  email.length >= 3 && email.length <= PERSON_EMAIL_MAX && EMAIL.test(email);

/** "How many places?" from the address bar: 1 to MAX_PLACES, default 1. */
export function placesParam(raw: unknown): number {
  const n = typeof raw === "string" && /^\d{1,3}$/.test(raw) ? Number(raw) : 1;
  return Math.min(MAX_PLACES, Math.max(1, n));
}

export type PeopleResult =
  | { ok: true; buyer: boolean; others: Person[] }
  | { ok: false; rowErrors: Record<number, string>; message: string };

/** Check the rows from the Who page: every row needs a name and a different, valid email. */
export function checkPeople(rows: readonly Person[], buyerEmail: string): PeopleResult {
  const rowErrors: Record<number, string> = {};
  if (rows.length < 1 || rows.length > MAX_PLACES) {
    return { ok: false, rowErrors, message: `Choose between 1 and ${MAX_PLACES} places.` };
  }
  const seen = new Set<string>();
  const me = normaliseEmail(buyerEmail);
  let buyer = false;
  const others: Person[] = [];
  rows.forEach((r, i) => {
    const name = r.name.trim().replace(/\s+/g, " ");
    const email = normaliseEmail(r.email);
    if (!name) rowErrors[i] = "Enter their name.";
    else if (name.length > PERSON_NAME_MAX) rowErrors[i] = `Use ${PERSON_NAME_MAX} characters or fewer for the name.`;
    else if (!validEmail(email)) rowErrors[i] = "Enter an email address like name@example.com.";
    else if (seen.has(email)) rowErrors[i] = "This email is already in the list: each person needs their own.";
    if (rowErrors[i]) return;
    seen.add(email);
    if (email === me) buyer = true;
    else others.push({ name, email });
  });
  const bad = Object.keys(rowErrors).length;
  if (bad) {
    return { ok: false, rowErrors, message: bad === 1 ? "Check the highlighted row." : `Check the ${bad} highlighted rows.` };
  }
  return { ok: true, buyer, others };
}

export type CheckoutCourse = { id: string; title: string; unitCents: number };

export type PlannedLine = CheckoutCourse & { quantity: number; buyerIncluded: boolean };

/**
 * The order lines for these people: the buyer gets each course they don't
 * own; every other person gets every course. Lines nobody needs are left out.
 */
export function planLines(
  courses: readonly CheckoutCourse[],
  people: { buyer: boolean; othersCount: number; buyerOwns: ReadonlySet<string> },
): { lines: PlannedLine[]; totalCents: number } {
  const lines: PlannedLine[] = [];
  for (const c of courses) {
    const buyerIncluded = people.buyer && !people.buyerOwns.has(c.id);
    const quantity = (buyerIncluded ? 1 : 0) + people.othersCount;
    if (quantity > 0) lines.push({ ...c, quantity, buyerIncluded });
  }
  return { lines, totalCents: lines.reduce((t, l) => t + l.unitCents * l.quantity, 0) };
}

export const checkoutPath = (kind: "course" | "bundle", id: string, places?: number) =>
  `/checkout/${kind}/${id}${places && places > 1 ? `?places=${places}` : ""}`;

export const claimPath = (token: string) => `/claim/${token}`;
