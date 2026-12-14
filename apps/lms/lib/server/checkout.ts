import { eq } from "drizzle-orm";
import { qualifications, users } from "db";
import type { AccessContext } from "@/lib/access";
import { bundlePath, bundlePrice } from "@/lib/bundleOffer";
import type { CheckoutCourse, Person } from "@/lib/checkout";
import { canBuy, coursePath } from "@/lib/courseOffer";
import { type PaystackConfig, readPaystackConfig } from "@/lib/paystack";
import { authorize } from "./auth";
import { loadBundles, startBundleOrder } from "./bundles";
import type { ServerCtx } from "./context";
import { BUY_MESSAGES, OrderError, startCourseOrder } from "./orders";
import { LEARNER, ownedCourseIds } from "./seats";

/**
 * The "Who is it for?" page (/checkout/course/<id>, /checkout/bundle/<id>;
 * design.md §14, 2026-12-13, phase 3). Buy always comes here first.
 */

export type CheckoutKind = "course" | "bundle";

export type CheckoutOffer = {
  kind: CheckoutKind;
  id: string;
  title: string;
  /** The course or bundle page. */
  backHref: string;
  /** What each person gets. */
  courses: CheckoutCourse[];
  /** What each other person costs: every course at full price. */
  personCents: number;
  /** What the buyer's own place costs (courses they don't have yet). */
  myCents: number;
  /** Courses in it the buyer already has. */
  iHave: string[];
  /** The buyer already has everything in it. */
  iHaveAll: boolean;
  me: { name: string; email: string };
};

export async function getCheckoutOffer(
  ctx: ServerCtx,
  actor: AccessContext | null,
  kind: CheckoutKind,
  id: string,
  config: PaystackConfig | null = readPaystackConfig(),
): Promise<CheckoutOffer> {
  const a = await authorize(ctx, actor, LEARNER, "order.checkout_page");
  if (!config) throw new OrderError(BUY_MESSAGES.closed, "closed");
  const [me] = await ctx.db.select({ name: users.displayName, email: users.email }).from(users).where(eq(users.id, a.userId));
  if (!me) throw new OrderError(BUY_MESSAGES.unavailable, "unavailable");

  let title: string;
  let backHref: string;
  let courses: CheckoutCourse[];
  if (kind === "course") {
    const [c] = await ctx.db
      .select({
        id: qualifications.id,
        title: qualifications.title,
        kind: qualifications.kind,
        status: qualifications.status,
        archivedAt: qualifications.archivedAt,
        priceCents: qualifications.priceCents,
      })
      .from(qualifications)
      .where(eq(qualifications.id, id));
    if (!c || c.status !== "active" || c.archivedAt !== null || !canBuy(c)) throw new OrderError(BUY_MESSAGES.unavailable, "unavailable");
    title = c.title;
    backHref = coursePath(c.id);
    courses = [{ id: c.id, title: c.title, unitCents: c.priceCents! }];
  } else {
    const [b] = await loadBundles(ctx.db, [id]);
    if (!b || !b.onSale) throw new OrderError(BUY_MESSAGES.unavailable, "unavailable");
    title = b.title;
    backHref = bundlePath(b.id);
    courses = bundlePrice(b.courses).sellable.map((c) => ({ id: c.id, title: c.title, unitCents: c.priceCents ?? 0 }));
  }
  const owned = await ownedCourseIds(ctx.db, a.userId, courses.map((c) => c.id));
  const personCents = courses.reduce((t, c) => t + c.unitCents, 0);
  if (personCents <= 0) throw new OrderError(BUY_MESSAGES.free, "free");
  return {
    kind,
    id,
    title,
    backHref,
    courses,
    personCents,
    myCents: courses.filter((c) => !owned.has(c.id)).reduce((t, c) => t + c.unitCents, 0),
    iHave: courses.filter((c) => owned.has(c.id)).map((c) => c.title),
    iHaveAll: courses.every((c) => owned.has(c.id)),
    me,
  };
}

/** The signed-in account's email (to spot the buyer's own row on the Who page). */
export async function accountEmail(ctx: Pick<ServerCtx, "db">, userId: string): Promise<string> {
  const [me] = await ctx.db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  return me?.email ?? "";
}

/** Pay with Paystack on the Who page: create (or reuse) the order. */
export function startCheckout(
  ctx: ServerCtx,
  actor: AccessContext | null,
  kind: CheckoutKind,
  id: string,
  people: readonly Person[],
  config: PaystackConfig | null = readPaystackConfig(),
  receiptCompany: string | null = null,
): Promise<{ orderId: string; reused: boolean }> {
  return kind === "course"
    ? startCourseOrder(ctx, actor, id, config, people, receiptCompany)
    : startBundleOrder(ctx, actor, id, config, people, receiptCompany);
}
