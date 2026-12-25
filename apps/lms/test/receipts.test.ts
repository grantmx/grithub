import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cohorts, orders, qualifications } from "db";
import {
  buildReceiptPayload,
  readPimConfig,
  readReceiptResponse,
  receiptErrorCode,
  receiptLineDescription,
  sastMonth,
} from "@/lib/pim";
import { signFields } from "@/lib/payfast";
import { AccessDeniedError } from "@/lib/server/auth";
import { startCheckout } from "@/lib/server/checkout";
import { memoryOutbox, renderEmail } from "@/lib/server/email";
import {
  type ItnDeps,
  getOrderForAdmin,
  getOwnOrder,
  handleItn,
  listOwnOrders,
  markOrderRefunded,
  orderReference,
  runOrderHousekeeping,
  startCourseOrder,
} from "@/lib/server/orders";
import { type ReceiptDeps, issueReceipt, listStuckReceipts, retryReceiptForAdmin } from "@/lib/server/receipts";
import { actorFor, auditActions, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

/**
 * GRIT Hub's receipts from Please Invoice Me (ADR-024 phase 4; design.md §14,
 * 2026-12-13). PIM is a fake here: no request leaves the test. All people,
 * keys and amounts are made up.
 */

const CONFIG = { mode: "sandbox" as const, merchantId: "10000999", merchantKey: "fakekey123", passphrase: "fake-passphrase" };
const PAYFAST_IP = "197.97.145.150";
const PIM = { url: "https://pim.test.invalid", apiKey: "pim_test_fake_key" };

describe("lib/pim (pure)", () => {
  it("reads the config: both values, https only (http for localhost outside production)", () => {
    expect(readPimConfig({})).toBeNull();
    expect(readPimConfig({ PIM_URL: "https://pim.example.invalid/", PIM_API_KEY: "k" })).toEqual({ url: "https://pim.example.invalid", apiKey: "k" });
    expect(readPimConfig({ PIM_URL: "http://pim.example.invalid", PIM_API_KEY: "k" })).toBeNull();
    expect(readPimConfig({ PIM_URL: "http://localhost:3000", PIM_API_KEY: "k" })).toEqual({ url: "http://localhost:3000", apiKey: "k" });
    expect(readPimConfig({ PIM_URL: "http://localhost:3000", PIM_API_KEY: "k", VERCEL_ENV: "production" })).toBeNull();
    expect(readPimConfig({ PIM_URL: "https://pim.example.invalid" })).toBeNull();
  });

  it("describes lines without naming anyone", () => {
    expect(receiptLineDescription({ title: "AI Basics", kind: "short_course", bundleTitle: null })).toBe("AI Basics (short course)");
    expect(receiptLineDescription({ title: "JS Programmer", kind: "accredited", bundleTitle: "Front Desk" })).toBe(
      "JS Programmer (accredited programme, paid seat, Front Desk bundle)",
    );
  });

  it("dates the period in South African time", () => {
    expect(sastMonth(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01");
    expect(sastMonth(new Date("2026-12-31T21:30:00Z"))).toBe("2026-12");
  });

  it("builds a paid receipt to a one-off payer, never emailed by PIM", () => {
    const paidAt = new Date("2026-12-13T08:15:00Z");
    expect(
      buildReceiptPayload({
        orderId: "o-1",
        reference: "GRIT-1042",
        paidAt,
        paymentReference: "900001",
        payer: { name: " Fake Buyer ", email: "buyer@example.invalid", companyName: "Fake Co (Pty) Ltd" },
        lines: [{ title: "AI Basics", kind: "short_course", bundleTitle: null, quantity: 3, unitCents: 45050 }],
      }),
    ).toEqual({
      idempotencyKey: "lms-order-o-1",
      type: "receipt",
      send: false,
      period: { month: "2026-12", timezone: "Africa/Johannesburg" },
      currency: "ZAR",
      payer: { name: "Fake Buyer", email: "buyer@example.invalid", companyName: "Fake Co (Pty) Ltd" },
      payment: { method: "online", reference: "900001", paidAt: "2026-12-13T08:15:00.000Z" },
      lines: [{ description: "AI Basics (short course)", quantity: 3, unitNet: 450.5, meta: { order: "GRIT-1042" } }],
    });
  });

  it("reads PIM's answer and error codes, trusting nothing else", () => {
    const ok = { invoice: { id: "cm1", type: "receipt", number: "INV-0043", url: "https://pim.example.invalid/en/invoice/x" } };
    expect(readReceiptResponse(ok)).toEqual({ id: "cm1", number: "INV-0043", url: "https://pim.example.invalid/en/invoice/x" });
    expect(readReceiptResponse({ invoice: { ...ok.invoice, type: "invoice" } })).toBeNull();
    expect(readReceiptResponse({ invoice: { ...ok.invoice, url: "javascript:alert(1)" } })).toBeNull();
    expect(readReceiptResponse(null)).toBeNull();
    expect(receiptErrorCode(401, { error: { code: "unauthorized" } })).toBe("unauthorized");
    expect(receiptErrorCode(502, "<html>")).toBe("http_502");
    expect(receiptErrorCode(400, { error: { code: "Bad Code <b>" } })).toBe("http_400");
  });

  it("emails can carry an extra link after the lines (escaped)", () => {
    const { text, html } = renderEmail({
      subject: "S",
      heading: "H",
      lines: ["Line"],
      links: [{ label: "View your receipt (INV-1)", href: "https://pim.example.invalid/r?a=1&b=<2>" }],
      link: "https://lms.test.invalid/orders/x",
      cta: "View your order",
    });
    expect(text).toContain("View your receipt (INV-1): https://pim.example.invalid/r?a=1&b=<2>");
    expect(html).toContain('<a href="https://pim.example.invalid/r?a=1&#38;b=&#60;2&#62;">View your receipt (INV-1)</a>');
  });
});

// ---------------------------------------------------------------------------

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

async function course(priceCents = 45000) {
  const [q] = await t.db.insert(qualifications).values({ kind: "short_course", title: `Fake course ${tag()}`, status: "active", priceCents }).returning();
  await t.db.insert(cohorts).values({ qualificationId: q!.id, name: "Open enrolment", startsOn: "2026-01-01", openEnrolment: true });
  return q!;
}

async function person() {
  const ctx = makeCtx(t.db);
  const user = await makeUser(t.db);
  const { actor } = await actorFor(ctx, user.id);
  return { ctx, user, actor };
}

type Call = { method: string; url: string; body: unknown; auth: string | null };

/** A fake PIM: records calls and answers with `reply` (or throws, for "down"). */
function fakePim(reply: (call: Call, i: number) => { status: number; body: unknown } | "down") {
  const calls: Call[] = [];
  let counter = 0;
  const fetchFake = (async (url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const call: Call = {
      method: init?.method ?? "GET",
      url: String(url),
      body: init?.body ? JSON.parse(String(init.body)) : null,
      auth: headers.get("authorization"),
    };
    calls.push(call);
    const r = reply(call, calls.length - 1);
    if (r === "down") throw new TypeError("fetch failed");
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  const issued = () => {
    counter++;
    return {
      status: 201,
      body: {
        idempotent: false,
        invoice: { id: `cm${counter}`, type: "receipt", number: `INV-00${40 + counter}`, status: "paid", url: `https://pim.test.invalid/en/invoice/r${counter}` },
        customer: null,
        delivery: { requested: false, status: "not_requested" },
        warnings: [],
      },
    };
  };
  const deps: ReceiptDeps = { config: PIM, fetch: fetchFake, timeoutMs: 2000 };
  return { calls, deps, issued };
}

function itnDeps(receipts: ReceiptDeps | null): ItnDeps {
  return { config: CONFIG, sourceAllowed: async (ip) => ip === PAYFAST_IP, validate: async () => true, receipts };
}

async function pay(orderId: string, receipts: ReceiptDeps | null) {
  const [o] = await t.db.select().from(orders).where(eq(orders.id, orderId));
  const fields: [string, string][] = [
    ["m_payment_id", orderReference(o!.number)],
    ["pf_payment_id", `${Math.floor(Math.random() * 1e9)}`],
    ["payment_status", "COMPLETE"],
    ["amount_gross", (o!.totalCents / 100).toFixed(2)],
    ["merchant_id", CONFIG.merchantId],
  ];
  const body = new URLSearchParams([...fields, ["signature", signFields(fields, CONFIG.passphrase)]]).toString();
  return handleItn(makeCtx(t.db), body, PAYFAST_IP, itnDeps(receipts));
}

describe("issuing receipts", () => {
  it("after payment: the receipt first, then one confirmation email that links to it", async () => {
    const c = await course();
    const b = await person();
    const pim = fakePim(() => pim.issued());
    const { orderId } = await startCheckout(b.ctx, b.actor, "course", c.id, [{ name: "Me", email: b.user.email }], CONFIG, "  Fake   Co (Pty) Ltd ");
    expect(await pay(orderId, pim.deps)).toEqual({ http: 200, outcome: "paid" });

    expect(pim.calls).toHaveLength(1);
    const [call] = pim.calls;
    expect(call).toMatchObject({ method: "POST", url: "https://pim.test.invalid/api/integrations/v1/invoices", auth: `Bearer ${PIM.apiKey}` });
    expect(call!.body).toMatchObject({
      idempotencyKey: `lms-order-${orderId}`,
      type: "receipt",
      send: false,
      payer: { name: b.user.displayName, email: b.user.email, companyName: "Fake Co (Pty) Ltd" },
      payment: { method: "online" },
      lines: [{ description: `${c.title} (short course)`, quantity: 1, unitNet: 450 }],
    });

    expect(memoryOutbox).toHaveLength(1);
    expect(memoryOutbox[0]!.text).toContain("View your receipt (INV-0041): https://pim.test.invalid/en/invoice/r1");
    expect(await getOwnOrder(b.ctx, b.actor, orderId)).toMatchObject({ receipt: { number: "INV-0041", url: "https://pim.test.invalid/en/invoice/r1" } });
    expect(await listOwnOrders(b.ctx, b.actor)).toMatchObject([{ id: orderId, receiptNumber: "INV-0041" }]);
    expect(await auditActions(t.db)).toContain("order.receipt.issued");

    // Issuing again never calls PIM; the receipt is fixed once issued.
    expect(await issueReceipt(b.ctx, orderId, pim.deps)).toMatchObject({ issued: true, number: "INV-0041", already: true });
    expect(pim.calls).toHaveLength(1);
    await expect(t.db.update(orders).set({ receiptNumber: "INV-9999" }).where(eq(orders.id, orderId))).rejects.toThrow();
    await expect(t.db.update(orders).set({ receiptCompany: "Other" }).where(eq(orders.id, orderId))).rejects.toThrow();
  });

  it("PIM down: the confirmation goes without the link; the stuck list shows why; the daily job issues it without emailing", async () => {
    const c = await course();
    const b = await person();
    const admin = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
    const { actor: adminActor } = await actorFor(b.ctx, admin.id);
    let up = false;
    const pim = fakePim(() => (up ? pim.issued() : "down"));
    const { orderId } = await startCourseOrder(b.ctx, b.actor, c.id, CONFIG);
    await pay(orderId, pim.deps);

    expect(memoryOutbox).toHaveLength(1);
    expect(memoryOutbox[0]!.text).not.toContain("receipt");
    expect((await getOwnOrder(b.ctx, b.actor, orderId))!.receipt).toBeNull();
    expect((await listStuckReceipts(b.ctx, adminActor)).find((r) => r.orderId === orderId)).toMatchObject({ error: "unreachable", attempts: 1 });
    expect(await auditActions(t.db)).toContain("order.receipt.failed");

    up = true;
    memoryOutbox.length = 0;
    expect((await runOrderHousekeeping(b.ctx, pim.deps)).receipts).toBeGreaterThanOrEqual(1);
    expect(memoryOutbox.filter((m) => m.to === b.user.email)).toHaveLength(0);
    expect((await getOwnOrder(b.ctx, b.actor, orderId))!.receipt).not.toBeNull();
    expect((await listStuckReceipts(b.ctx, adminActor)).some((r) => r.orderId === orderId)).toBe(false);
  });

  it("without PIM configured nothing is called and the order waits, marked not configured", async () => {
    const c = await course();
    const b = await person();
    const { orderId } = await startCourseOrder(b.ctx, b.actor, c.id, CONFIG);
    await pay(orderId, { config: null, fetch: globalThis.fetch });
    const [o] = await t.db.select().from(orders).where(eq(orders.id, orderId));
    expect(o).toMatchObject({ receiptNumber: null, receiptError: "not_configured", receiptAttempts: 0 });
    expect(await runOrderHousekeeping(b.ctx, { config: null, fetch: globalThis.fetch })).toMatchObject({ receipts: 0 });
  });

  it("a 409 conflict (details changed since) fetches the original by its key; a 401 is recorded, never retried in a loop", async () => {
    const c = await course();
    const b = await person();
    const { orderId } = await startCourseOrder(b.ctx, b.actor, c.id, CONFIG);
    await pay(orderId, null);

    const denied = fakePim(() => ({ status: 401, body: { error: { code: "unauthorized", message: "x" } } }));
    expect(await issueReceipt(b.ctx, orderId, denied.deps)).toEqual({ issued: false, error: "unauthorized" });
    expect(denied.calls).toHaveLength(1);

    const conflict = fakePim((call) =>
      call.method === "POST"
        ? { status: 409, body: { error: { code: "idempotency_conflict", message: "x" } } }
        : { status: 200, body: { idempotent: true, invoice: { id: "cm9", type: "receipt", number: "INV-0099", url: "https://pim.test.invalid/en/invoice/r9" } } },
    );
    expect(await issueReceipt(b.ctx, orderId, conflict.deps)).toMatchObject({ issued: true, number: "INV-0099" });
    expect(conflict.calls.map((x) => x.method)).toEqual(["POST", "GET"]);
    expect(conflict.calls[1]!.url).toBe(`https://pim.test.invalid/api/integrations/v1/invoices?idempotencyKey=lms-order-${orderId}`);
    const [o] = await t.db.select().from(orders).where(eq(orders.id, orderId));
    expect(o).toMatchObject({ receiptNumber: "INV-0099", receiptError: null, receiptAttempts: 2 });
  });

  it("orders paid before phase 4 get receipts from the daily job, dated when they were paid", async () => {
    const c = await course();
    const b = await person();
    const { orderId } = await startCourseOrder(b.ctx, b.actor, c.id, CONFIG);
    await pay(orderId, null);
    const paidAt = new Date("2026-12-01T10:00:00Z");
    await t.db.update(orders).set({ paidAt }).where(eq(orders.id, orderId));
    const pim = fakePim(() => pim.issued());
    memoryOutbox.length = 0;
    await runOrderHousekeeping(b.ctx, pim.deps);
    const mine = pim.calls.find((x) => (x.body as { idempotencyKey: string }).idempotencyKey === `lms-order-${orderId}`);
    expect(mine!.body).toMatchObject({ send: false, period: { month: "2026-12" }, payment: { paidAt: paidAt.toISOString() } });
    expect(memoryOutbox).toHaveLength(0);
  });
});

describe("admins", () => {
  it("Try again is for SDP admins only, and refunds keep the receipt", async () => {
    const c = await course();
    const b = await person();
    const admin = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
    const { actor: adminActor } = await actorFor(b.ctx, admin.id);
    const { orderId } = await startCourseOrder(b.ctx, b.actor, c.id, CONFIG);
    await pay(orderId, null);
    const pim = fakePim(() => pim.issued());

    await expect(retryReceiptForAdmin(b.ctx, b.actor, orderId, pim.deps)).rejects.toBeInstanceOf(AccessDeniedError);
    const outcome = await retryReceiptForAdmin(b.ctx, adminActor, orderId, pim.deps);
    expect(outcome).toMatchObject({ issued: true });
    expect(await auditActions(t.db, admin.id)).toContain("admin.order.receipt_retried");

    await markOrderRefunded(b.ctx, adminActor, orderId, "Fake refund reason");
    const view = await getOrderForAdmin(b.ctx, adminActor, orderId);
    expect(view).toMatchObject({ status: "refunded", receipt: { number: (outcome as { number: string }).number } });
  });

  it("the company name is optional, tidied, kept apart in reused orders, and at most 200 characters", async () => {
    const c = await course();
    const b = await person();
    const me = [{ name: "Me", email: b.user.email }];
    const a1 = await startCheckout(b.ctx, b.actor, "course", c.id, me, CONFIG, null);
    expect(await startCheckout(b.ctx, b.actor, "course", c.id, me, CONFIG, "")).toEqual({ orderId: a1.orderId, reused: true });
    const a2 = await startCheckout(b.ctx, b.actor, "course", c.id, me, CONFIG, "Fake Co");
    expect(a2.orderId).not.toBe(a1.orderId);
    await expect(startCheckout(b.ctx, b.actor, "course", c.id, me, CONFIG, "x".repeat(201))).rejects.toThrow(/200 characters/);
  });
});
