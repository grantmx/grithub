import { and, asc, eq, inArray } from "drizzle-orm";
import { type Database, bundleCourses, bundles, qualifications } from "db";
import { type AccessContext, type Requirement, decide } from "@/lib/access";
import {
  BUNDLE_SUMMARY_MAX,
  BUNDLE_TITLE_MAX,
  type BundleCourseFacts,
  MIN_BUNDLE_COURSES,
  bundleOnSale,
  bundlePrice,
  bundleWarnings,
} from "@/lib/bundleOffer";
import { coverVersion } from "@/lib/courseOffer";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { CourseCover } from "./catalogue";
import type { ServerCtx } from "./context";
import { CoverError, cleanAlt, processCover } from "./courseCover";
import { type EvidenceStore, evidenceStore } from "./evidenceStore";
import { type PaystackConfig, readPaystackConfig } from "@/lib/paystack";
import { type Person, planLines } from "@/lib/checkout";
import { BUY_MESSAGES, OrderError, ownedCourseIds, placeOrder, purchasesOn, resolvePeople, toOrderLine } from "./orders";

/**
 * Bundles (phase 2 of docs/lms/bundles-and-payments.md; design.md §14,
 * 2026-12-13). SDP admins set them up on Admin → Courses → Bundles; learners
 * see published ones on Browse and at /learn/courses/bundles/<id>, and buy them through the
 * same Paystack checkout as single courses (lib/server/orders.ts). Pricing
 * rules are in lib/bundleOffer.ts. Audits hold ids and counts only.
 */

export const BUNDLE_ADMIN: Requirement = { kind: "roles", anyOf: ["sdp_admin"], stepUp: true };

export class BundleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BundleError";
  }
}

export type BundleStatus = "draft" | "active" | "archived";

export type BundleCourse = BundleCourseFacts & {
  nqfLevel: number | null;
  priceNote: string | null;
  cover: CourseCover | null;
};

export type Bundle = {
  id: string;
  title: string;
  summary: string | null;
  status: BundleStatus;
  cover: CourseCover | null;
  /** Every course in the bundle, in its order (sellable or not). */
  courses: BundleCourse[];
  /** Courses on sale in it, and their total. */
  sellable: BundleCourse[];
  totalCents: number;
  onSale: boolean;
};

const toCover = (key: string | null, alt: string | null): CourseCover | null =>
  key && alt ? { alt, version: coverVersion(key) } : null;

/** Bundles with their courses, in one round trip per table. */
export async function loadBundles(db: Database, ids?: string[]): Promise<Bundle[]> {
  if (ids && ids.length === 0) return [];
  const rows = await db
    .select()
    .from(bundles)
    .where(ids ? inArray(bundles.id, ids) : undefined)
    .orderBy(asc(bundles.title));
  if (rows.length === 0) return [];
  const links = await db
    .select({
      bundleId: bundleCourses.bundleId,
      id: qualifications.id,
      title: qualifications.title,
      kind: qualifications.kind,
      status: qualifications.status,
      archivedAt: qualifications.archivedAt,
      priceCents: qualifications.priceCents,
      priceNote: qualifications.priceNote,
      nqfLevel: qualifications.nqfLevel,
      coverKey: qualifications.coverBlobKey,
      coverAlt: qualifications.coverAlt,
    })
    .from(bundleCourses)
    .innerJoin(qualifications, eq(qualifications.id, bundleCourses.qualificationId))
    .where(inArray(bundleCourses.bundleId, rows.map((r) => r.id)))
    .orderBy(asc(bundleCourses.sortOrder), asc(qualifications.title));
  return rows.map((b) => {
    const courses: BundleCourse[] = links
      .filter((l) => l.bundleId === b.id)
      .map((l) => ({
        id: l.id,
        title: l.title,
        kind: l.kind,
        published: l.status === "active" && l.archivedAt === null,
        priceCents: l.priceCents,
        priceNote: l.priceNote,
        nqfLevel: l.nqfLevel,
        cover: toCover(l.coverKey, l.coverAlt),
      }));
    const price = bundlePrice(courses);
    return {
      id: b.id,
      title: b.title,
      summary: b.summary,
      status: b.status,
      cover: toCover(b.coverBlobKey, b.coverAlt),
      courses,
      sellable: price.sellable as BundleCourse[],
      totalCents: price.totalCents,
      onSale: bundleOnSale(b.status, courses),
    };
  });
}

/** Browse: bundles on sale (only while purchases are on). */
export async function listBundlesOnSale(ctx: Pick<ServerCtx, "db">): Promise<Bundle[]> {
  if (!purchasesOn()) return [];
  return (await loadBundles(ctx.db)).filter((b) => b.onSale);
}

/** A course page's "Also in the <bundle> bundle" lines. */
export async function bundlesWithCourse(ctx: Pick<ServerCtx, "db">, qualificationId: string): Promise<{ id: string; title: string; courses: number; totalCents: number }[]> {
  if (!purchasesOn()) return [];
  const ids = (
    await ctx.db.select({ id: bundleCourses.bundleId }).from(bundleCourses).where(eq(bundleCourses.qualificationId, qualificationId))
  ).map((r) => r.id);
  return (await loadBundles(ctx.db, ids))
    .filter((b) => b.onSale && b.sellable.some((c) => c.id === qualificationId))
    .map((b) => ({ id: b.id, title: b.title, courses: b.sellable.length, totalCents: b.totalCents }));
}

export type PublicBundle = Bundle & {
  /** False when an SDP admin previews a bundle learners can't see. */
  listed: boolean;
  buyable: boolean;
  viewer: {
    signedIn: boolean;
    /** Courses in the bundle this viewer already has (enrolled or a paid seat). */
    owned: string[];
    /** What this viewer would pay. */
    yourCents: number;
  };
};

/**
 * The public bundle page (/learn/courses/bundles/<id>): bundles on sale for everyone;
 * anything else only for SDP admins, as a preview.
 */
export async function getPublicBundle(ctx: Pick<ServerCtx, "db">, bundleId: string, actor: AccessContext | null): Promise<PublicBundle | null> {
  const [b] = await loadBundles(ctx.db, [bundleId]);
  if (!b) return null;
  const listed = b.onSale && purchasesOn();
  if (!listed && !(actor && decide(BUNDLE_ADMIN, actor).result === "allow")) return null;
  const owned = actor ? await ownedCourseIds(ctx.db, actor.userId, b.sellable.map((c) => c.id)) : new Set<string>();
  const price = bundlePrice(b.courses, owned);
  return {
    ...b,
    listed,
    buyable: listed,
    viewer: { signedIn: actor !== null, owned: [...owned], yourCents: price.yourCents },
  };
}

// ---------------------------------------------------------------------------
// Admin → Courses → Bundles (SDP admins)
// ---------------------------------------------------------------------------

export type AdminBundle = Bundle & { warnings: string[] };

export async function listBundlesForAdmin(ctx: ServerCtx, actor: AccessContext | null): Promise<AdminBundle[]> {
  await authorize(ctx, actor, BUNDLE_ADMIN, "admin.bundles.list");
  return (await loadBundles(ctx.db)).map((b) => ({ ...b, warnings: bundleWarnings(b.courses) }));
}

export async function getBundleForAdmin(ctx: ServerCtx, actor: AccessContext | null, bundleId: string): Promise<AdminBundle | null> {
  await authorize(ctx, actor, BUNDLE_ADMIN, "admin.bundles.view");
  const [b] = await loadBundles(ctx.db, [bundleId]);
  return b ? { ...b, warnings: bundleWarnings(b.courses) } : null;
}

export type BundleChoice = {
  id: string;
  title: string;
  kind: "accredited" | "short_course";
  priceCents: number | null;
  priceNote: string | null;
  published: boolean;
};

/** The edit page's checkbox list: every course that isn't archived, by title. */
export async function bundleCourseChoices(ctx: ServerCtx, actor: AccessContext | null): Promise<BundleChoice[]> {
  await authorize(ctx, actor, BUNDLE_ADMIN, "admin.bundles.choices");
  const rows = await ctx.db
    .select({
      id: qualifications.id,
      title: qualifications.title,
      kind: qualifications.kind,
      priceCents: qualifications.priceCents,
      priceNote: qualifications.priceNote,
      status: qualifications.status,
      archivedAt: qualifications.archivedAt,
    })
    .from(qualifications)
    .orderBy(asc(qualifications.title));
  return rows
    .filter((r) => r.archivedAt === null)
    .map((r) => ({ id: r.id, title: r.title, kind: r.kind, priceCents: r.priceCents, priceNote: r.priceNote, published: r.status === "active" }));
}

export type BundleInput = {
  /** null = a new bundle. */
  bundleId: string | null;
  title: string;
  summary: string;
  /** Ticked courses, in the order of the list. */
  courseIds: string[];
  coverAlt: string;
  coverFile: Uint8Array | null;
  removeCover: boolean;
};

const bundleCoverKey = (bundleId: string, hash: string) => `bundle-covers/${bundleId}/${hash}.webp`;

/**
 * Create or save a bundle. A published bundle must keep at least 2 sellable
 * courses; drafts may hold any number while they're being set up.
 */
export async function saveBundle(
  ctx: ServerCtx,
  actor: AccessContext | null,
  input: BundleInput,
  deps: { store: EvidenceStore } = { store: evidenceStore() },
): Promise<{ bundleId: string; created: boolean }> {
  const admin = await authorize(ctx, actor, BUNDLE_ADMIN, "admin.bundles.save");
  const title = input.title.replace(/\s+/g, " ").trim();
  const summary = input.summary.replace(/\s+/g, " ").trim() || null;
  if (title.length < 2 || title.length > BUNDLE_TITLE_MAX) throw new BundleError(`Give the bundle a name (2 to ${BUNDLE_TITLE_MAX} characters).`);
  if (summary && summary.length > BUNDLE_SUMMARY_MAX) throw new BundleError(`Keep the description to ${BUNDLE_SUMMARY_MAX} characters or fewer.`);
  const courseIds = [...new Set(input.courseIds)];
  if (courseIds.length > 50) throw new BundleError("A bundle can hold up to 50 courses.");

  const known = courseIds.length
    ? await ctx.db
        .select({ id: qualifications.id, kind: qualifications.kind, priceCents: qualifications.priceCents, status: qualifications.status, archivedAt: qualifications.archivedAt, title: qualifications.title })
        .from(qualifications)
        .where(inArray(qualifications.id, courseIds))
    : [];
  if (known.length !== courseIds.length) throw new BundleError("One of the courses no longer exists. Reload the page and try again.");
  const unpriced = known.find((c) => c.kind === "accredited" && c.priceCents === null);
  if (unpriced) throw new BundleError(`${unpriced.title} has no price, so it can't be bundled.`);

  let existing: { status: BundleStatus; coverBlobKey: string | null; coverAlt: string | null } | undefined;
  if (input.bundleId) {
    [existing] = await ctx.db
      .select({ status: bundles.status, coverBlobKey: bundles.coverBlobKey, coverAlt: bundles.coverAlt })
      .from(bundles)
      .where(eq(bundles.id, input.bundleId));
    if (!existing) throw new BundleError("Bundle not found.");
    if (existing.status === "active") {
      const facts = known.map((c) => ({ ...c, published: c.status === "active" && c.archivedAt === null }));
      if (bundlePrice(facts).sellable.length < MIN_BUNDLE_COURSES) {
        throw new BundleError(`A published bundle needs at least ${MIN_BUNDLE_COURSES} courses on sale. Unpublish it first to change that.`);
      }
    }
  }

  // Cover: validated before anything is written.
  let processed: Awaited<ReturnType<typeof processCover>> | null = null;
  let alt: string | null = existing?.coverAlt ?? null;
  try {
    if (input.coverFile && input.coverFile.byteLength > 0) {
      alt = cleanAlt(input.coverAlt);
      processed = await processCover(input.coverFile);
    } else if (input.removeCover) {
      alt = null;
    } else if (existing?.coverBlobKey) {
      alt = cleanAlt(input.coverAlt);
    }
  } catch (e) {
    if (e instanceof CoverError) throw new BundleError(e.message);
    throw e;
  }

  const bundleId = await ctx.db.transaction(async (tx) => {
    let id = input.bundleId;
    if (!id) {
      const [row] = await tx.insert(bundles).values({ title, summary }).returning({ id: bundles.id });
      id = row!.id;
    }
    let coverBlobKey = existing?.coverBlobKey ?? null;
    if (processed) {
      coverBlobKey = bundleCoverKey(id, processed.hash);
      if (!(await deps.store.head(coverBlobKey))) await deps.store.put(coverBlobKey, processed.bytes, "image/webp");
    } else if (input.removeCover) {
      coverBlobKey = null;
    }
    await tx
      .update(bundles)
      .set({ title, summary, coverBlobKey, coverAlt: coverBlobKey ? alt : null })
      .where(eq(bundles.id, id));
    await tx.delete(bundleCourses).where(eq(bundleCourses.bundleId, id));
    if (courseIds.length) {
      await tx.insert(bundleCourses).values(courseIds.map((qualificationId, i) => ({ bundleId: id!, qualificationId, sortOrder: i })));
    }
    return id;
  });
  if (existing?.coverBlobKey && (processed || input.removeCover)) {
    const now = processed ? bundleCoverKey(bundleId, processed.hash) : null;
    if (existing.coverBlobKey !== now) await deps.store.remove(existing.coverBlobKey).catch(() => undefined);
  }
  await writeAudit(ctx, {
    action: input.bundleId ? "admin.bundle.updated" : "admin.bundle.created",
    actorId: admin.userId,
    entityType: "bundle",
    entityId: bundleId,
    after: { courses: courseIds.length, hasCover: processed !== null || (!input.removeCover && Boolean(existing?.coverBlobKey)) },
  });
  return { bundleId, created: !input.bundleId };
}

/** Publish (needs at least 2 courses on sale) or unpublish. */
export async function setBundlePublished(ctx: ServerCtx, actor: AccessContext | null, bundleId: string, publish: boolean): Promise<void> {
  const admin = await authorize(ctx, actor, BUNDLE_ADMIN, "admin.bundles.publish");
  const [b] = await loadBundles(ctx.db, [bundleId]);
  if (!b) throw new BundleError("Bundle not found.");
  if (publish && b.sellable.length < MIN_BUNDLE_COURSES) {
    throw new BundleError(`Add at least ${MIN_BUNDLE_COURSES} courses on sale before publishing.`);
  }
  await ctx.db
    .update(bundles)
    .set({ status: publish ? "active" : "draft" })
    .where(and(eq(bundles.id, bundleId)));
  await writeAudit(ctx, {
    action: publish ? "admin.bundle.published" : "admin.bundle.unpublished",
    actorId: admin.userId,
    entityType: "bundle",
    entityId: bundleId,
  });
}

/** /learn/courses/bundles/<id>/cover: published bundles for everyone; drafts for SDP admins. */
export async function bundleCoverForRequest(ctx: Pick<ServerCtx, "db">, bundleId: string, actor: AccessContext | null): Promise<{ key: string; listed: boolean } | null> {
  const [b] = await ctx.db
    .select({ key: bundles.coverBlobKey, status: bundles.status })
    .from(bundles)
    .where(eq(bundles.id, bundleId));
  if (!b?.key) return null;
  const listed = b.status === "active";
  if (!listed && !(actor && decide(BUNDLE_ADMIN, actor).result === "allow")) return null;
  return { key: b.key, listed };
}

/**
 * Buy a bundle for yourself and/or others (`people` from the Who page; null =
 * just you): one order line per course, at the courses' listed prices (no
 * discount), tagged with the bundle. The buyer pays only for the courses they
 * don't have yet; everyone else gets every course (design.md §14, 2026-12-13).
 */
export async function startBundleOrder(
  ctx: ServerCtx,
  actor: AccessContext | null,
  bundleId: string,
  config: PaystackConfig | null = readPaystackConfig(),
  people: readonly Person[] | null = null,
  receiptCompany: string | null = null,
): Promise<{ orderId: string; reused: boolean }> {
  const a = await authorize(ctx, actor, { kind: "user" }, "order.start_bundle");
  if (!config) throw new OrderError(BUY_MESSAGES.closed, "closed");
  const [b] = await loadBundles(ctx.db, [bundleId]);
  if (!b || !b.onSale) throw new OrderError(BUY_MESSAGES.unavailable, "unavailable");
  const who = await resolvePeople(ctx.db, a.userId, people);
  const owned = who.buyer ? await ownedCourseIds(ctx.db, a.userId, b.sellable.map((c) => c.id)) : new Set<string>();
  if (who.others.length === 0) {
    const { toBuy, yourCents } = bundlePrice(b.courses, owned);
    if (toBuy.length === 0) throw new OrderError(BUY_MESSAGES.owned, "owned");
    if (yourCents <= 0) throw new OrderError(BUY_MESSAGES.free, "free");
  }
  const { lines, totalCents } = planLines(
    b.sellable.map((c) => ({ id: c.id, title: c.title, unitCents: c.priceCents ?? 0 })),
    { buyer: who.buyer, othersCount: who.others.length, buyerOwns: owned },
  );
  if (totalCents <= 0) throw new OrderError(BUY_MESSAGES.free, "free");
  return placeOrder(ctx, a.userId, lines.map((l) => toOrderLine(l, { id: b.id, title: b.title })), who.others, { receiptCompany });
}
