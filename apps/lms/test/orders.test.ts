import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cohorts, enrolments, orderLines, orders, qualifications, seats } from "db";
import { AccessDeniedError } from "@/lib/server/auth";
import { getPublicCourse } from "@/lib/server/coursePublic";
import { memoryOutbox } from "@/lib/server/email";
import {
  type InitializePayment,
  OrderError,
  cancelOwnOrder,
  getOrderForAdmin,
  getOwnOrder,
  listOrdersForAdmin,
  listOwnOrders,
  listOwnSeatNotes,
  listPaidSeats,
  markOrderRefunded,
  orderReference,
  runOrderHousekeeping,
  startCourseOrder,
  startPayment,
} from "@/lib/server/orders";
import { actorFor, auditActions, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";
import { CONFIG, PAYSTACK_IP, fakeDeps as deps, payOrder, send, webhookFor } from "./paystackFake";

/**
 * Buying single courses with Paystack (ADR-024, phase 1). All people, courses
 * and Paystack keys here are made up; webhooks are built and signed by the
 * test (./paystackFake), and Paystack's verify call and source check are stubbed.
 */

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

async function referenceOf(orderId: string) {
  const [o] = await t.db.select({ number: orders.number }).from(orders).where(eq(orders.id, orderId));
  return orderReference(o!.number);
}

/** Pays the order (one charge.success webhook). */
const pay = (orderId: string) => payOrder(t.db, orderId);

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

  it("starts a Paystack transaction for the buyer's own pending order only, from the order as stored", async () => {
    const c = await course();
    const { ctx, actor, user } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    const bodies: Parameters<InitializePayment>[1][] = [];
    const init: InitializePayment = async (_config, body) => {
      bodies.push(body);
      return "https://checkout.paystack.com/fake-access-code";
    };
    expect(await startPayment(ctx, actor, orderId, CONFIG, init)).toEqual({ url: "https://checkout.paystack.com/fake-access-code" });
    const ref = await referenceOf(orderId);
    expect(bodies[0]).toMatchObject({
      email: user.email,
      amount: 45000,
      currency: "ZAR",
      callback_url: `https://lms.test.invalid/orders/${orderId}`,
      metadata: { order_id: orderId, cancel_action: `https://lms.test.invalid/orders/${orderId}/cancel` },
    });
    expect(bodies[0]!.reference.startsWith(`${ref}-`)).toBe(true);
    // Paystack refuses a reference twice: every trip gets a new one.
    await startPayment(ctx, actor, orderId, CONFIG, init);
    expect(bodies[1]!.reference).not.toBe(bodies[0]!.reference);
    // Nothing about the buyer but their email goes to Paystack.
    expect(JSON.stringify(bodies[0])).not.toContain(user.displayName);

    const other = await buyer();
    expect(await startPayment(other.ctx, other.actor, orderId, CONFIG, init)).toBeNull();
    expect(await getOwnOrder(other.ctx, other.actor, orderId)).toBeNull();
    expect(await startPayment(ctx, actor, orderId, null, init)).toBeNull();
    expect(bodies).toHaveLength(2);
  });

  it("the buyer can cancel an unpaid order from Paystack's cancel link", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    expect(await cancelOwnOrder(ctx, actor, orderId)).toBe(true);
    expect(await cancelOwnOrder(ctx, actor, orderId)).toBe(false);
    expect((await getOwnOrder(ctx, actor, orderId))?.status).toBe("cancelled");
    const init: InitializePayment = async () => "https://checkout.paystack.com/x";
    expect(await startPayment(ctx, actor, orderId, CONFIG, init)).toBeNull();
  });
});

describe("Paystack webhook", () => {
  it("pays and fulfils a short course once: enrolled, seat placed, one confirmation email", async () => {
    const c = await course();
    const { ctx, actor, user } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    const w = await webhookFor(t.db, orderId);

    expect(await send(t.db, w)).toEqual({ http: 200, outcome: "paid" });
    const view = await getOwnOrder(ctx, actor, orderId);
    expect(view).toMatchObject({ status: "paid", paymentReference: w.reference });
    expect(view!.lines[0]!.seats).toMatchObject([{ status: "placed" }]);
    const enrolled = await t.db.select().from(enrolments).where(and(eq(enrolments.userId, user.id), eq(enrolments.cohortId, c.cohortId)));
    expect(enrolled).toMatchObject([{ status: "active" }]);
    expect(memoryOutbox).toHaveLength(1);
    expect(memoryOutbox[0]!.subject).toBe(`Order ${await referenceOf(orderId)} confirmed`);
    expect(memoryOutbox[0]!.text).toContain("R450");
    expect(memoryOutbox[0]!.link).toBe(`https://lms.test.invalid/orders/${orderId}`);

    // Paystack repeats webhooks: nothing happens twice.
    expect(await send(t.db, w)).toEqual({ http: 200, outcome: "duplicate" });
    expect(await t.db.select().from(seats).where(eq(seats.userId, user.id))).toHaveLength(1);
    expect(memoryOutbox).toHaveLength(1);
    expect(await listOwnOrders(ctx, actor)).toMatchObject([{ id: orderId, status: "paid", items: c.title }]);

    // A second, different payment for the same order is flagged for a refund.
    expect(await send(t.db, await webhookFor(t.db, orderId))).toEqual({ http: 200, outcome: "duplicate" });
    expect(await auditActions(t.db)).toContain("order.payment.repeat");
  });

  it("rejects bad signatures, other sources, unverified payments, wrong amounts and unknown orders, without paying", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    const ref = await referenceOf(orderId);
    const reject = async (w: Promise<Awaited<ReturnType<typeof webhookFor>>>, reason: string, d = deps(), ip: string | null = PAYSTACK_IP) =>
      expect(await send(t.db, await w, d, ip)).toEqual({ http: 400, outcome: "rejected", reason });

    await reject(webhookFor(t.db, orderId, { secretKey: "sk_test_wrong" }), "signature");
    const tampered = await webhookFor(t.db, orderId);
    expect(await send(t.db, { ...tampered, body: tampered.body.replace("Fake", "Evil") })).toMatchObject({ reason: "signature" });
    expect(await send(t.db, { ...tampered, signature: "" })).toMatchObject({ reason: "signature" });
    await reject(webhookFor(t.db, orderId), "source", deps(), "203.0.113.9");
    await reject(webhookFor(t.db, orderId), "source", deps(), null);
    await reject(webhookFor(t.db, orderId, { charge: { amountCents: 450 } }), "amount");
    await reject(webhookFor(t.db, orderId, { charge: { currency: "NGN" } }), "amount");
    await reject(webhookFor(t.db, orderId, { charge: { status: "abandoned" } }), "not_valid");
    await reject(webhookFor(t.db, orderId), "not_valid", deps({ verify: async () => null }));
    await reject(webhookFor(t.db, orderId, { reference: "GRIT-999999999-abcd1234" }), "unknown_order");
    await reject(webhookFor(t.db, orderId, { reference: ref }), "reference");
    await reject(webhookFor(t.db, orderId), "purchases_off", deps({ config: null }));

    expect((await getOwnOrder(ctx, actor, orderId))?.status).toBe("pending");
    expect(memoryOutbox).toHaveLength(0);
    expect(await auditActions(t.db)).toContain("order.payment.rejected");
  });

  it("ignores other events, and the website's co-working payments on the same Paystack account", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    const before = (await auditActions(t.db)).filter((x) => x === "order.payment.rejected").length;
    expect(await send(t.db, await webhookFor(t.db, orderId, { event: "transfer.success" }))).toEqual({ http: 200, outcome: "ignored" });
    // A Payment Page reference (Paystack's own) and another prefix: not LMS orders.
    expect(await send(t.db, await webhookFor(t.db, orderId, { reference: "T123456789012345" }))).toEqual({ http: 200, outcome: "ignored" });
    expect(await send(t.db, await webhookFor(t.db, orderId, { reference: "EVIL-1001-abcd1234" }))).toEqual({ http: 200, outcome: "ignored" });
    // Still checked first: an unsigned one is rejected.
    const w = await webhookFor(t.db, orderId, { reference: "T123456789012345" });
    expect(await send(t.db, { ...w, signature: "" })).toMatchObject({ http: 400, reason: "signature" });
    expect((await auditActions(t.db)).filter((x) => x === "order.payment.rejected").length).toBe(before + 1);
    expect((await getOwnOrder(ctx, actor, orderId))?.status).toBe("pending");
  });

  it("answers 500 when Paystack's verify call fails, so Paystack tries again", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    const down = deps({ verify: async () => Promise.reject(new Error("timeout")) });
    expect(await send(t.db, await webhookFor(t.db, orderId), down)).toEqual({ http: 500, outcome: "error" });
    expect((await getOwnOrder(ctx, actor, orderId))?.status).toBe("pending");
  });

  it("still accepts a late payment on a cancelled order", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    await cancelOwnOrder(ctx, actor, orderId);
    expect(await pay(orderId)).toMatchObject({ outcome: "paid" });
    expect((await getOwnOrder(ctx, actor, orderId))?.status).toBe("paid");
  });

  it("a short course without an open cohort leaves the paid seat for staff", async () => {
    const c = await course({ open: false });
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    await pay(orderId);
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
    await pay(orderId);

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
    await pay(orderId);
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
    await pay(again.orderId);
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

  it("a paid order needs its Paystack reference, which then never changes", async () => {
    const c = await course();
    const { ctx, actor } = await buyer();
    const { orderId } = await startCourseOrder(ctx, actor, c.id, CONFIG);
    await expect(t.db.update(orders).set({ status: "paid", paidAt: new Date() }).where(eq(orders.id, orderId))).rejects.toThrow();
    await pay(orderId);
    await expect(t.db.update(orders).set({ paystackReference: "GRIT-1-other123" }).where(eq(orders.id, orderId))).rejects.toThrow();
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
    await pay(paidId);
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
