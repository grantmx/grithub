import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cohorts, enrolments, orderLines, orders, qualifications, seats } from "db";
import { bundleOnSale, bundlePrice, bundleWarnings, notSellable } from "@/lib/bundleOffer";
import { signFields } from "@/lib/payfast";
import { AccessDeniedError } from "@/lib/server/auth";
import {
  BundleError,
  getPublicBundle,
  listBundlesForAdmin,
  listBundlesOnSale,
  saveBundle,
  setBundlePublished,
  startBundleOrder,
} from "@/lib/server/bundles";
import { getPublicCourse } from "@/lib/server/coursePublic";
import { memoryOutbox } from "@/lib/server/email";
import { type ItnDeps, getOwnOrder, handleItn, listOwnOrders, orderReference } from "@/lib/server/orders";
import { actorFor, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

/** Bundles (ADR-024 phase 2). All people, courses and PayFast credentials are made up. */

const CONFIG = { mode: "sandbox" as const, merchantId: "10000999", merchantKey: "fakekey123", passphrase: "fake-passphrase" };
const PAYFAST_IP = "197.97.145.150";
const ENV = { PAYFAST_MERCHANT_ID: CONFIG.merchantId, PAYFAST_MERCHANT_KEY: CONFIG.merchantKey, PAYFAST_PASSPHRASE: CONFIG.passphrase, PAYFAST_MODE: "sandbox" };

describe("bundle rules (pure)", () => {
  const c = (id: string, over: Partial<Parameters<typeof notSellable>[0]> = {}) => ({
    id,
    title: id,
    kind: "short_course" as const,
    published: true,
    priceCents: 45000,
    ...over,
  });

  it("sums the sellable courses' listed prices; free short courses add R0; unpriced programmes and drafts drop out", () => {
    const courses = [
      c("a"),
      c("b", { priceCents: 30000 }),
      c("free", { priceCents: null }),
      c("acc", { kind: "accredited", priceCents: 1_800_000 }),
      c("unpriced", { kind: "accredited", priceCents: null }),
      c("draft", { published: false }),
    ];
    const p = bundlePrice(courses);
    expect(p.sellable.map((x) => x.id)).toEqual(["a", "b", "free", "acc"]);
    expect(p.totalCents).toBe(45000 + 30000 + 1_800_000);
    expect(notSellable(courses[4]!)).toBe("no_price");
    expect(notSellable(courses[5]!)).toBe("unpublished");
  });

  it("a buyer pays only for the courses they don't have yet", () => {
    const p = bundlePrice([c("a"), c("b", { priceCents: 30000 }), c("x", { priceCents: 60000 })], new Set(["b"]));
    expect(p.totalCents).toBe(135000);
    expect(p.yourCents).toBe(105000);
    expect(p.toBuy.map((x) => x.id)).toEqual(["a", "x"]);
  });

  it("is on sale only when published with at least 2 sellable courses, and says why not", () => {
    expect(bundleOnSale("active", [c("a"), c("b")])).toBe(true);
    expect(bundleOnSale("draft", [c("a"), c("b")])).toBe(false);
    expect(bundleOnSale("active", [c("a"), c("Complaints", { published: false })])).toBe(false);
    expect(bundleWarnings([c("a"), c("Complaints", { published: false })])).toEqual([
      "Complaints isn't published",
      "Needs at least 2 courses on sale",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

let t: TestDb;
const saved: Record<string, string | undefined> = {};
beforeAll(async () => {
  t = await createTestDb();
  for (const [k, v] of Object.entries(ENV)) {
    saved[k] = process.env[k];
    process.env[k] = v;
  }
});
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await t?.teardown();
});
beforeEach(() => {
  memoryOutbox.length = 0;
});

let n = 0;
const tag = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

async function course(opts: { kind?: "accredited" | "short_course"; priceCents?: number | null; status?: "draft" | "active" } = {}) {
  const kind = opts.kind ?? "short_course";
  const [q] = await t.db
    .insert(qualifications)
    .values({
      kind,
      title: `Fake course ${tag()}`,
      status: opts.status ?? "active",
      priceCents: opts.priceCents === undefined ? 45000 : opts.priceCents,
      ...(kind === "accredited" ? { curriculumCode: `C-${tag()}`, nqfLevel: 5 } : {}),
    })
    .returning();
  const [cohort] = await t.db
    .insert(cohorts)
    .values(
      kind === "short_course"
        ? { qualificationId: q!.id, name: "Open enrolment", startsOn: "2026-01-01", openEnrolment: true }
        : { qualificationId: q!.id, name: "Intake", startsOn: "2027-01-01", endsOn: "2027-12-31" },
    )
    .returning();
  return { ...q!, cohortId: cohort!.id };
}

async function admin() {
  const ctx = makeCtx(t.db);
  const u = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
  return { ctx, actor: (await actorFor(ctx, u.id)).actor };
}

async function learner() {
  const ctx = makeCtx(t.db);
  const u = await makeUser(t.db);
  return { ctx, user: u, actor: (await actorFor(ctx, u.id)).actor };
}

const noStore = { store: { head: async () => false, put: async () => undefined, remove: async () => undefined, read: async () => null } } as never;

async function bundleOf(courseIds: string[], publish = true) {
  const a = await admin();
  const { bundleId } = await saveBundle(a.ctx, a.actor, { bundleId: null, title: `Fake bundle ${tag()}`, summary: "Three fake courses", courseIds, coverAlt: "", coverFile: null, removeCover: false }, noStore);
  if (publish) await setBundlePublished(a.ctx, a.actor, bundleId, true);
  return bundleId;
}

const deps: ItnDeps = { config: CONFIG, sourceAllowed: async (ip) => ip === PAYFAST_IP, validate: async () => true };

async function payItn(orderId: string) {
  const [o] = await t.db.select({ number: orders.number, total: orders.totalCents }).from(orders).where(eq(orders.id, orderId));
  const amount = `${Math.floor(o!.total / 100)}.${String(o!.total % 100).padStart(2, "0")}`;
  const fields: [string, string][] = [
    ["m_payment_id", orderReference(o!.number)],
    ["pf_payment_id", `${Math.floor(Math.random() * 1e9)}`],
    ["payment_status", "COMPLETE"],
    ["amount_gross", amount],
    ["merchant_id", CONFIG.merchantId],
  ];
  const body = new URLSearchParams([...fields, ["signature", signFields(fields, CONFIG.passphrase)]]).toString();
  return handleItn(makeCtx(t.db), body, PAYFAST_IP, deps);
}

describe("setting up bundles (SDP admins)", () => {
  it("creates a draft, publishes it with 2+ courses on sale, and refuses unpriced programmes", async () => {
    const a = await admin();
    const one = await course();
    const two = await course({ priceCents: 30000 });
    const unpriced = await course({ kind: "accredited", priceCents: null });
    const input = { bundleId: null, title: "  Customer   care starter ", summary: "", courseIds: [one.id], coverAlt: "", coverFile: null, removeCover: false };

    const { bundleId, created } = await saveBundle(a.ctx, a.actor, input, noStore);
    expect(created).toBe(true);
    await expect(setBundlePublished(a.ctx, a.actor, bundleId, true)).rejects.toBeInstanceOf(BundleError);
    await expect(saveBundle(a.ctx, a.actor, { ...input, bundleId, courseIds: [one.id, unpriced.id] }, noStore)).rejects.toThrow(/has no price/);

    await saveBundle(a.ctx, a.actor, { ...input, bundleId, courseIds: [two.id, one.id] }, noStore);
    await setBundlePublished(a.ctx, a.actor, bundleId, true);
    const listed = (await listBundlesForAdmin(a.ctx, a.actor)).find((b) => b.id === bundleId)!;
    expect(listed).toMatchObject({ title: "Customer care starter", status: "active", totalCents: 75000, onSale: true, warnings: [] });
    expect(listed.courses.map((c) => c.id)).toEqual([two.id, one.id]);

    // A published bundle can't be cut below 2 courses on sale.
    await expect(saveBundle(a.ctx, a.actor, { ...input, bundleId, courseIds: [one.id] }, noStore)).rejects.toThrow(/at least 2/);
  });

  it("is for SDP admins only", async () => {
    const l = await learner();
    await expect(listBundlesForAdmin(l.ctx, l.actor)).rejects.toBeInstanceOf(AccessDeniedError);
    const sa = await makeUser(t.db, { roles: ["super_admin"], passkeys: 1 });
    const ctx = makeCtx(t.db);
    await expect(listBundlesForAdmin(ctx, (await actorFor(ctx, sa.id)).actor)).rejects.toBeInstanceOf(AccessDeniedError);
  });
});

describe("bundles for learners", () => {
  it("shows on Browse, on its page and as 'Also in' while on sale; drafts are SDP-admin previews only", async () => {
    const one = await course();
    const two = await course({ priceCents: 30000 });
    const live = await bundleOf([one.id, two.id]);
    const draft = await bundleOf([one.id, two.id], false);
    const l = await learner();

    const onSale = (await listBundlesOnSale(l.ctx)).map((b) => b.id);
    expect(onSale).toContain(live);
    expect(onSale).not.toContain(draft);
    expect(await getPublicBundle(l.ctx, live, null)).toMatchObject({ listed: true, totalCents: 75000, viewer: { signedIn: false } });
    expect(await getPublicBundle(l.ctx, draft, l.actor)).toBeNull();
    const a = await admin();
    expect(await getPublicBundle(a.ctx, draft, a.actor)).toMatchObject({ listed: false, buyable: false });
    expect((await getPublicCourse(l.ctx, one.id, null))!.alsoIn).toEqual([expect.objectContaining({ id: live, courses: 2, totalCents: 75000 })]);
  });

  it("sells what's left when a course is unpublished, and hides the bundle below 2 courses", async () => {
    const one = await course();
    const two = await course({ priceCents: 30000 });
    const three = await course({ priceCents: 60000 });
    const id = await bundleOf([one.id, two.id, three.id]);
    const l = await learner();
    expect((await getPublicBundle(l.ctx, id, null))!.totalCents).toBe(135000);

    await t.db.update(qualifications).set({ status: "draft" }).where(eq(qualifications.id, three.id));
    expect(await getPublicBundle(l.ctx, id, null)).toMatchObject({ totalCents: 75000, onSale: true });
    await t.db.update(qualifications).set({ status: "draft" }).where(eq(qualifications.id, two.id));
    expect(await getPublicBundle(l.ctx, id, null)).toBeNull();
    expect((await listBundlesOnSale(l.ctx)).some((b) => b.id === id)).toBe(false);
  });

  it("charges only for the courses the buyer doesn't have yet", async () => {
    const one = await course();
    const two = await course({ priceCents: 30000 });
    const three = await course({ priceCents: 60000 });
    const id = await bundleOf([one.id, two.id, three.id]);
    const l = await learner();
    await t.db.insert(enrolments).values({ userId: l.user.id, cohortId: two.cohortId });

    const page = await getPublicBundle(l.ctx, id, l.actor);
    expect(page!.viewer).toMatchObject({ owned: [two.id], yourCents: 105000 });
    const { orderId } = await startBundleOrder(l.ctx, l.actor, id, CONFIG);
    const lines = await t.db.select().from(orderLines).where(eq(orderLines.orderId, orderId));
    expect(lines.map((x) => x.qualificationId).sort()).toEqual([one.id, three.id].sort());
    expect(lines.every((x) => x.kind === "bundle" && x.bundleId === id)).toBe(true);
    const [o] = await t.db.select().from(orders).where(eq(orders.id, orderId));
    expect(o!.totalCents).toBe(105000);
    // Buy again: the same pending order.
    expect(await startBundleOrder(l.ctx, l.actor, id, CONFIG)).toEqual({ orderId, reused: true });
  });

  it("refuses when the buyer has every course, or when purchases are off", async () => {
    const one = await course();
    const two = await course({ priceCents: 30000 });
    const id = await bundleOf([one.id, two.id]);
    const l = await learner();
    await expect(startBundleOrder(l.ctx, l.actor, id, null)).rejects.toMatchObject({ code: "closed" });
    await t.db.insert(enrolments).values([
      { userId: l.user.id, cohortId: one.cohortId },
      { userId: l.user.id, cohortId: two.cohortId },
    ]);
    await expect(startBundleOrder(l.ctx, l.actor, id, CONFIG)).rejects.toMatchObject({ code: "owned" });
  });

  it("a paid bundle enrols short courses (free ones too) and leaves accredited seats for staff", async () => {
    const paid = await course();
    const free = await course({ priceCents: null });
    const programme = await course({ kind: "accredited", priceCents: 1_800_000 });
    const id = await bundleOf([paid.id, free.id, programme.id]);
    const l = await learner();

    const { orderId } = await startBundleOrder(l.ctx, l.actor, id, CONFIG);
    expect(await payItn(orderId)).toMatchObject({ outcome: "paid" });

    const enrolled = await t.db.select({ cohortId: enrolments.cohortId }).from(enrolments).where(and(eq(enrolments.userId, l.user.id), eq(enrolments.status, "active")));
    expect(enrolled.map((e) => e.cohortId).sort()).toEqual([paid.cohortId, free.cohortId].sort());
    const userSeats = await t.db.select().from(seats).where(eq(seats.userId, l.user.id));
    expect(userSeats.find((s) => s.qualificationId === programme.id)?.status).toBe("claimed");
    expect(userSeats.filter((s) => s.status === "placed")).toHaveLength(2);

    const view = await getOwnOrder(l.ctx, l.actor, orderId);
    expect(view!.lines.every((x) => x.bundleTitle !== null)).toBe(true);
    const [mine] = await listOwnOrders(l.ctx, l.actor);
    expect(mine!.items).toMatch(/^Fake bundle /);
    expect(memoryOutbox[0]!.text).toContain("Fake bundle");
  });
});
