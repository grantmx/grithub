/**
 * Bundles (phase 2 of docs/lms/bundles-and-payments.md; design.md §14,
 * 2026-12-13). Pure rules shared by the bundle page, Browse, Admin and the
 * order: no I/O.
 *
 * - A course can be sold in a bundle when it is published and has a price:
 *   any short course (a free one adds R0) or an accredited programme with an
 *   amount. Unpriced accredited programmes can't be bundled.
 * - The price is the sum of the sellable courses' listed prices, no discount.
 *   A course that stops being sellable drops out ("sell what's left").
 * - A bundle is on sale when it is published with at least 2 sellable courses.
 * - A buyer who already has some of the courses pays only for the rest.
 */

export const MIN_BUNDLE_COURSES = 2;
export const BUNDLE_TITLE_MAX = 120;
export const BUNDLE_SUMMARY_MAX = 300;

export type BundleCourseFacts = {
  id: string;
  title: string;
  kind: "accredited" | "short_course";
  /** Course published and not archived. */
  published: boolean;
  priceCents: number | null;
};

export type NotSellable = "unpublished" | "no_price";

/** Why a course can't be sold in a bundle, or null when it can. */
export function notSellable(c: BundleCourseFacts): NotSellable | null {
  if (!c.published) return "unpublished";
  if (c.kind === "accredited" && c.priceCents === null) return "no_price";
  return null;
}

/** What a course adds to a bundle's price: free short courses add R0. */
export const bundleUnitCents = (c: Pick<BundleCourseFacts, "priceCents">) => c.priceCents ?? 0;

export function bundlePrice(courses: readonly BundleCourseFacts[], owned: ReadonlySet<string> = new Set()) {
  const sellable = courses.filter((c) => notSellable(c) === null);
  const toBuy = sellable.filter((c) => !owned.has(c.id));
  return {
    sellable,
    toBuy,
    totalCents: sellable.reduce((t, c) => t + bundleUnitCents(c), 0),
    /** What this buyer pays: the courses they don't have yet. */
    yourCents: toBuy.reduce((t, c) => t + bundleUnitCents(c), 0),
  };
}

export function bundleOnSale(status: "draft" | "active" | "archived", courses: readonly BundleCourseFacts[]): boolean {
  return status === "active" && bundlePrice(courses).sellable.length >= MIN_BUNDLE_COURSES;
}

/** Admin → Bundles warnings, e.g. "Complaints isn't published". */
export function bundleWarnings(courses: readonly BundleCourseFacts[]): string[] {
  const out: string[] = [];
  for (const c of courses) {
    const why = notSellable(c);
    if (why === "unpublished") out.push(`${c.title} isn't published`);
    if (why === "no_price") out.push(`${c.title} has no price`);
  }
  if (bundlePrice(courses).sellable.length < MIN_BUNDLE_COURSES) out.push(`Needs at least ${MIN_BUNDLE_COURSES} courses on sale`);
  return out;
}

export const bundlePath = (id: string) => `/learn/courses/bundles/${id}`;
export const bundleCoverPath = (id: string, version: string) => `/learn/courses/bundles/${id}/cover?v=${encodeURIComponent(version)}`;
/** "1 course", "3 courses" */
export const courseCount = (n: number) => `${n} course${n === 1 ? "" : "s"}`;
