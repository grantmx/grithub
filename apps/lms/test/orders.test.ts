import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cohorts, enrolments, orderLines, orders, qualifications, seats } from "db";
import { signFields } from "@/lib/payfast";
import { AccessDeniedError } from "@/lib/server/auth";
import { getPublicCourse } from "@/lib/server/coursePublic";
import { memoryOutbox } from "@/lib/server/email";
import {
  type ItnDeps,
  OrderError,
  cancelOwnOrder,
  checkoutForm,
  getOrderForAdmin,
  getOwnOrder,
  handleItn,
  listOrdersForAdmin,
  listOwnOrders,
  listOwnSeatNotes,
  listPaidSeats,
  markOrderRefunded,
  orderReference,
  runOrderHousekeeping,
  startCourseOrder,
} from "@/lib/server/orders";
import { actorFor, auditActions, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

/**
 * Buying single courses with PayFast (ADR-024, phase 1). All people, courses
 * and PayFast credentials here are made up; the ITN is built and signed by
 * the test, and PayFast's validate call and source check are stubbed.
 */

const CONFIG = { mode: "sandbox" as const, merchantId: "10000999", merchantKey: "fakekey123", passphrase: "fake-passphrase" };
const PAYFAST_IP = "197.97.145.150";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t?.teardown();
});
beforeEach(() => {
  memoryOutbox.length = 0;
});

let n = 0;
const tag = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

async function course(opts: { kind?: "accredited" | "short_course"; priceCents?: number | null; status?: "draft" | "active"; open?: boolean } = {}) {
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
        ? (opts.open ?? true)
          ? { qualificationId: q!.id, name: "Open enrolment", startsOn: "2026-01-01", openEnrolment: true }
          : { qualificationId: q!.id, name: "Closed intake", startsOn: "2026-01-01", endsOn: "2026-12-31" }
        : { qualificationId: q!.id, name: "Intake", startsOn: "2027-01-01", endsOn: "2027-12-31" },
    )
    .returning();
  return { ...q!, cohortId: cohort!.id };
}

async function buyer() {
  const ctx = makeCtx(t.db);
  const u = await makeUser(t.db);
  const { actor } = await actorFor(ctx, u.id);
  return { ctx, user: u, actor };
}

const deps = (over: Partial<ItnDeps> = {}): ItnDeps => ({
  config: CONFIG,
  sourceAllowed: async (ip) => ip === PAYFAST_IP,
  validate: async () => true,
  ...over,
});

async function referenceOf(orderId: string) {
  const [o] = await t.db.select({ number: orders.number }).from(orders).where(eq(orders.id, orderId));
  return orderReference(o!.number);
}

/** An ITN as PayFast sends it, signed with the (fake) passphrase. */
async function itn(orderId: string, over: Record<string, string> = {}, passphrase = CONFIG.passphrase) {
  const fields: [string, string][] = Object.entries({
    m_payment_id: await referenceOf(orderId),
    pf_payment_id: `${Math.floor(Math.random() * 1e9)}`,
    payment_status: "COMPLETE",
    item_name: "Fake course",
    item_description: "",
    amount_gross: "450.00",
    amount_fee: "-10.35",
    amount_net: "439.65",
    name_first: "Fake",
    name_last: "Buyer",
    email_address: "buyer@example.invalid",
    merchant_id: CONFIG.merchantId,
    ...over,
  });
  return new URLSearchParams([...fields, ["signature", signFields(fields, passphrase)]]).toString();
}

describe("starting an order", () => {
  it("creates a pending order for a paid short course at the course's price, and reuses it", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const first = await startCourseOrder(ctx, actor, c.id, CONFIG);
    expect(first.reused).toBe(false);
    const [o] = await t.db.select().from(orders).where(eq(orders.id, first.orderId));
    expect(o).toMatchObject({ status: "pending", totalCents: 45000, currency: "ZAR", buyerUserId: actor.userId });
    expect(o!.number).toBeGreaterThanOrEqual(1001);
    const lines = await t.db.select().from(orderLines).where(eq(orderLines.orderId, first.orderId));
    expect(lines).toMatchObject([{ qualificationId: c.id, quantity: 1, unitCents: 45000, title: c.title }]);
    expect(await startCourseOrder(ctx, actor, c.id, CONFIG)).toEqual({ orderId: first.orderId, reused: true });
    expect(await auditActions(t.db, actor.userId)).toContain("order.created");
  });

  it("refuses when purchases are off, and free, unpublished or already-enrolled courses", async () => {
    const { ctx, actor, user } = await buyer();
    const paid = await course();
    await expect(startCourseOrder(ctx, actor, paid.id, null)).rejects.toMatchObject({ code: "closed" });
    const free = await course({ priceCents: null });
    await expect(startCourseOrder(ctx, actor, free.id, CONFIG)).rejects.toMatchObject({ code: "unavailable" });
    const draft = await course({ status: "draft" });
    await expect(startCourseOrder(ctx, actor, draft.id, CONFIG)).rejects.toMatchObject({ code: "unavailable" });
    const unpriced = await course({ kind: "accredited", priceCents: null });
    await expect(startCourseOrder(ctx, actor, unpriced.id, CONFIG)).rejects.toBeInstanceOf(OrderError);
    await t.db.insert(enrolments).values({ userId: user.id, cohortId: paid.cohortId });
    await expect(startCourseOrder(ctx, actor, paid.id, CONFIG)).rejects.toMatchObject({ code: "enrolled" });
  });

  it("needs a signed-in user who finished setup", async () => {
    const c = await course();
    await expect(startCourseOrder(makeCtx(t.db), null, c.id, CONFIG)).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("signs the PayFast form for the buyer's own pending order only", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    const form = await checkoutForm(ctx, actor, orderId, CONFIG);
    expect(form?.action).toBe("https://sandbox.payfast.co.za/eng/process");
    const fields = Object.fromEntries(form!.fields);
    expect(fields).toMatchObject({
      merchant_id: CONFIG.merchantId,
      amount: "450.00",
      m_payment_id: await referenceOf(orderId),
      notify_url: "https://lms.test.invalid/api/payfast/itn",
      return_url: `https://lms.test.invalid/orders/${orderId}`,
      cancel_url: `https://lms.test.invalid/orders/${orderId}/cancel`,
    });
    const other = await buyer();
    expect(await checkoutForm(other.ctx, other.actor, orderId, CONFIG)).toBeNull();
    expect(await getOwnOrder(other.ctx, other.actor, orderId)).toBeNull();
  });

  it("the buyer can cancel an unpaid order from PayFast's cancel link", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    expect(await cancelOwnOrder(ctx, actor, orderId)).toBe(true);
    expect(await cancelOwnOrder(ctx, actor, orderId)).toBe(false);
    expect((await getOwnOrder(ctx, actor, orderId))?.status).toBe("cancelled");
    expect(await checkoutForm(ctx, actor, orderId, CONFIG)).toBeNull();
  });
});

describe("PayFast ITN", () => {
  it("pays and fulfils a short course once: enrolled, seat placed, one confirmation email", async () => {
    const c = await course();
    const { ctx, actor, user } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    const body = await itn(orderId, { pf_payment_id: "900001" });

    expect(await handleItn(makeCtx(t.db), body, PAYFAST_IP, deps())).toEqual({ http: 200, outcome: "paid" });
    const view = await getOwnOrder(ctx, actor, orderId);
    expect(view).toMatchObject({ status: "paid", payfastPaymentId: "900001" });
    expect(view!.lines[0]!.seats).toMatchObject([{ status: "placed" }]);
    const enrolled = await t.db.select().from(enrolments).where(and(eq(enrolments.userId, user.id), eq(enrolments.cohortId, c.cohortId)));
    expect(enrolled).toMatchObject([{ status: "active" }]);
    expect(memoryOutbox).toHaveLength(1);
    expect(memoryOutbox[0]!.subject).toBe(`Order ${await referenceOf(orderId)} confirmed`);
    expect(memoryOutbox[0]!.text).toContain("R450");
    expect(memoryOutbox[0]!.link).toBe(`https://lms.test.invalid/orders/${orderId}`);

    // PayFast repeats ITNs: nothing happens twice.
    expect(await handleItn(makeCtx(t.db), body, PAYFAST_IP, deps())).toEqual({ http: 200, outcome: "duplicate" });
    expect(await t.db.select().from(seats).where(eq(seats.userId, user.id))).toHaveLength(1);
    expect(memoryOutbox).toHaveLength(1);
    expect(await listOwnOrders(ctx, actor)).toMatchObject([{ id: orderId, status: "paid", items: c.title }]);
  });

  it("rejects bad signatures, other sources, other merchants, wrong amounts and unknown orders, without paying", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    const reject = async (body: string, ip: string, reason: string, d = deps()) =>
      expect(await handleItn(makeCtx(t.db), body, ip, d)).toEqual({ http: 400, outcome: "rejected", reason });

    await reject(await itn(orderId, {}, "wrong-passphrase"), PAYFAST_IP, "signature");
    await reject(await itn(orderId), "203.0.113.9", "source");
    await reject(await itn(orderId, { merchant_id: "10000000" }), PAYFAST_IP, "merchant");
    await reject(await itn(orderId, { amount_gross: "4.50" }), PAYFAST_IP, "amount");
    await reject(await itn(orderId, { m_payment_id: "GRIT-999999999" }), PAYFAST_IP, "unknown_order");
    await reject(await itn(orderId, { m_payment_id: "EVIL-1001" }), PAYFAST_IP, "reference");
    await reject(await itn(orderId), PAYFAST_IP, "not_valid", deps({ validate: async () => false }));
    await reject(await itn(orderId), PAYFAST_IP, "purchases_off", deps({ config: null }));

    expect((await getOwnOrder(ctx, actor, orderId))?.status).toBe("pending");
    expect(memoryOutbox).toHaveLength(0);
    expect(await auditActions(t.db)).toContain("order.itn.rejected");
  });

  it("answers 500 when PayFast's validate call fails, so PayFast tries again", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    const down = deps({ validate: async () => Promise.reject(new Error("timeout")) });
    expect(await handleItn(makeCtx(t.db), await itn(orderId), PAYFAST_IP, down)).toEqual({ http: 500, outcome: "error" });
    expect((await getOwnOrder(ctx, actor, orderId))?.status).toBe("pending");
  });

  it("records a failed payment, and still accepts a late payment on a cancelled order", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    expect(await handleItn(makeCtx(t.db), await itn(orderId, { payment_status: "FAILED" }), PAYFAST_IP, deps())).toMatchObject({ outcome: "failed" });
    expect((await getOwnOrder(ctx, actor, orderId))?.status).toBe("failed");

    const second = await startCourseOrder(ctx, actor, c.id, CONFIG);
    expect(second.orderId).not.toBe(orderId);
    await cancelOwnOrder(ctx, actor, second.orderId);
    expect(await handleItn(makeCtx(t.db), await itn(second.orderId), PAYFAST_IP, deps())).toMatchObject({ outcome: "paid" });
    expect((await getOwnOrder(ctx, actor, second.orderId))?.status).toBe("paid");
  });

  it("a short course without an open cohort leaves the paid seat for staff", async () => {
    const c = await course({ open: false });
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    await handleItn(makeCtx(t.db), await itn(orderId), PAYFAST_IP, deps());
    expect((await getOwnOrder(ctx, actor, orderId))!.lines[0]!.seats).toMatchObject([{ status: "claimed" }]);
  });
});

describe("accredited programmes: paid seats", () => {
  it("pays for a seat, lists it for staff, and places it when staff enrol the learner", async () => {
    const p = await course({ kind: "accredited", priceCents: 1_800_000 });
    const { ctx, actor, user } = await buyer();
    const admin = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
    const { actor: adminActor } = await actorFor(ctx, admin.id);

    const { orderId } = await startCourseOrder(ctx, actor, p.id, CONFIG);
    await handleItn(makeCtx(t.db), await itn(orderId, { amount_gross: "18000.00" }), PAYFAST_IP, deps());

    // Not enrolled: staff collect the QCTO details and choose the cohort.
    expect(await t.db.select().from(enrolments).where(eq(enrolments.userId, user.id))).toHaveLength(0);
    expect(memoryOutbox[0]!.text).toContain("We'll be in touch to complete your registration.");
    expect(await listOwnSeatNotes(ctx, actor)).toMatchObject([{ qualificationId: p.id, state: "paid", orderId }]);
    const coursePage = await getPublicCourse(ctx, p.id, actor);
    expect(coursePage?.viewer.paidSeat).toBe(true);
    await expect(startCourseOrder(ctx, actor, p.id, CONFIG)).rejects.toMatchObject({ code: "paid" });

    const waiting = await listPaidSeats(ctx, adminActor);
    expect(waiting.find((s) => s.orderId === orderId)).toMatchObject({ userId: user.id, qualificationId: p.id });

    // Staff enrol the learner the usual way: the seat is placed by the trigger.
    const [e] = await t.db.insert(enrolments).values({ userId: user.id, cohortId: p.cohortId }).returning();
    const [seat] = await t.db.select().from(seats).where(eq(seats.userId, user.id));
    expect(seat).toMatchObject({ status: "placed", enrolmentId: e!.id });
    expect((await listPaidSeats(ctx, adminActor)).some((s) => s.orderId === orderId)).toBe(false);
    expect(await listOwnSeatNotes(ctx, actor)).toEqual([]);
  });

  it("paid seats and orders are for SDP admins only", async () => {
    const { ctx, actor } = await buyer();
    await expect(listPaidSeats(ctx, actor)).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(listOrdersForAdmin(ctx, actor)).rejects.toBeInstanceOf(AccessDeniedError);
    const facilitator = await makeUser(t.db, { roles: ["facilitator"] });
    await expect(listPaidSeats(ctx, (await actorFor(ctx, facilitator.id)).actor)).rejects.toBeInstanceOf(AccessDeniedError);
  });
});

describe("refunds", () => {
  it("an SDP admin marks a paid order refunded: seat and enrolment withdrawn, progress kept, audited", async () => {
    const c = await course();
    const { ctx, actor, user } = await buyer();
    const admin = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
    const { actor: adminActor } = await actorFor(ctx, admin.id);
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);

    await expect(markOrderRefunded(ctx, adminActor, orderId, "Asked for a refund")).rejects.toBeInstanceOf(OrderError);
    await handleItn(makeCtx(t.db), await itn(orderId), PAYFAST_IP, deps());
    await expect(markOrderRefunded(ctx, actor, orderId, "Asked for a refund")).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(markOrderRefunded(ctx, adminActor, orderId, "")).rejects.toBeInstanceOf(OrderError);

    expect(await markOrderRefunded(ctx, adminActor, orderId, "Asked for a refund")).toEqual({ seats: 1, enrolments: 1 });
    const view = await getOrderForAdmin(ctx, adminActor, orderId);
    expect(view).toMatchObject({ status: "refunded", refundReason: "Asked for a refund", buyer: { id: user.id } });
    expect(view!.lines[0]!.seats).toMatchObject([{ status: "withdrawn" }]);
    const [e] = await t.db.select().from(enrolments).where(and(eq(enrolments.userId, user.id), eq(enrolments.cohortId, c.cohortId)));
    expect(e!.status).toBe("withdrawn");
    expect(await listOwnSeatNotes(ctx, actor)).toMatchObject([{ qualificationId: c.id, state: "refunded" }]);
    expect(await auditActions(t.db, admin.id)).toContain("order.refunded");
    await expect(markOrderRefunded(ctx, adminActor, orderId, "Again")).rejects.toBeInstanceOf(OrderError);

    // Buying again re-activates the old enrolment (progress kept).
    const again = await startCourseOrder(ctx, actor, c.id, CONFIG);
    await handleItn(makeCtx(t.db), await itn(again.orderId), PAYFAST_IP, deps());
    const [back] = await t.db.select().from(enrolments).where(eq(enrolments.id, e!.id));
    expect(back!.status).toBe("active");
  });
});

describe("money records", () => {
  it("orders and lines can't be deleted, and an order's total can't change", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    await expect(t.db.delete(orderLines).where(eq(orderLines.orderId, orderId))).rejects.toThrow();
    await expect(t.db.delete(orders).where(eq(orders.id, orderId))).rejects.toThrow();
    await expect(t.db.update(orders).set({ totalCents: 1 }).where(eq(orders.id, orderId))).rejects.toThrow();
    await expect(t.db.update(orderLines).set({ unitCents: 1 }).where(eq(orderLines.orderId, orderId))).rejects.toThrow();
  });
});

describe("daily housekeeping", () => {
  it("cancels orders left unpaid for 24 hours and retries unsent confirmations", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    const later = makeCtx(t.db, { now: () => new Date(Date.now() + 25 * 60 * 60 * 1000) });

    const c2 = await course();
    const { orderId: paidId } = await startCourseOrder(ctx, actor, c2.id, CONFIG);
    await handleItn(makeCtx(t.db), await itn(paidId), PAYFAST_IP, deps());
    await t.db.update(orders).set({ confirmationSentAt: null }).where(eq(orders.id, paidId));
    memoryOutbox.length = 0;

    const result = await runOrderHousekeeping(later);
    expect(result.expired).toBeGreaterThanOrEqual(1);
    expect(result.confirmations).toBeGreaterThanOrEqual(1);
    expect((await getOwnOrder(ctx, actor, orderId))?.status).toBe("cancelled");
    expect(memoryOutbox.some((m) => m.link.endsWith(paidId))).toBe(true);
    expect((await runOrderHousekeeping(later)).confirmations).toBe(0);
  });
});
