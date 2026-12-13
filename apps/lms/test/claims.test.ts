import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bundleCourses, bundles, cohorts, enrolments, orderLines, orderRecipients, orders, qualifications, seats } from "db";
import { signFields } from "@/lib/payfast";
import { AccessDeniedError } from "@/lib/server/auth";
import { getCheckoutOffer, startCheckout } from "@/lib/server/checkout";
import {
  CLAIM_TTL_MS,
  claimByToken,
  claimPlaces,
  getClaimResult,
  giveToSomeoneElse,
  listWaitingPlaces,
  lookupClaim,
  maskEmail,
  movePlace,
  resendClaim,
} from "@/lib/server/claims";
import { sha256Hex } from "@/lib/server/crypto";
import { memoryOutbox } from "@/lib/server/email";
import {
  type ItnDeps,
  fulfilOrder,
  getOrderForAdmin,
  getOwnOrder,
  handleItn,
  markOrderRefunded,
  orderReference,
  runOrderHousekeeping,
} from "@/lib/server/orders";
import { actorFor, auditActions, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

/**
 * Buying for others (ADR-024 phase 3; design.md §14, 2026-12-13): the Who
 * page's order, claim emails and links, claiming by email, "already had it",
 * Resend, Give to someone else, the admin Move and refunds. All people,
 * courses and PayFast credentials here are made up.
 */

const CONFIG = { mode: "sandbox" as const, merchantId: "10000999", merchantKey: "fakekey123", passphrase: "fake-passphrase" };
const PAYFAST_IP = "197.97.145.150";
const DAY = 86_400_000;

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

async function course(opts: { kind?: "accredited" | "short_course"; priceCents?: number } = {}) {
  const kind = opts.kind ?? "short_course";
  const [q] = await t.db
    .insert(qualifications)
    .values({
      kind,
      title: `Fake course ${tag()}`,
      status: "active",
      priceCents: opts.priceCents ?? 45000,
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

async function person(now?: () => Date) {
  const ctx = makeCtx(t.db, now ? { now } : {});
  const user = await makeUser(t.db);
  const { actor } = await actorFor(ctx, user.id);
  return { ctx, user, actor };
}

const deps: ItnDeps = { config: CONFIG, sourceAllowed: async (ip) => ip === PAYFAST_IP, validate: async () => true };

async function payByItn(orderId: string) {
  const [o] = await t.db.select().from(orders).where(eq(orders.id, orderId));
  const fields: [string, string][] = [
    ["m_payment_id", orderReference(o!.number)],
    ["pf_payment_id", `${Math.floor(Math.random() * 1e9)}`],
    ["payment_status", "COMPLETE"],
    ["amount_gross", (o!.totalCents / 100).toFixed(2)],
    ["merchant_id", CONFIG.merchantId],
  ];
  const body = new URLSearchParams([...fields, ["signature", signFields(fields, CONFIG.passphrase)]]).toString();
  return handleItn(makeCtx(t.db), body, PAYFAST_IP, deps);
}

/** The claim token from the last email sent to this address. */
function tokenFor(email: string): string {
  const m = [...memoryOutbox].reverse().find((e) => e.to === email);
  if (!m) throw new Error(`no email to ${email}`);
  return m.link.split("/claim/")[1]!;
}

const enrolmentOf = async (userId: string, cohortId: string) =>
  (await t.db.select().from(enrolments).where(and(eq(enrolments.userId, userId), eq(enrolments.cohortId, cohortId))))[0];

describe("the Who page's order", () => {
  it("one line per course: the buyer and each person a place, at full price; identical orders are reused", async () => {
    const c = await course();
    const b = await person();
    const people = [
      { name: b.user.displayName, email: b.user.email },
      { name: "Fake Person One", email: "one@example.invalid" },
      { name: "Fake Person Two", email: "TWO@example.invalid" },
    ];
    const { orderId, reused } = await startCheckout(b.ctx, b.actor, "course", c.id, people, CONFIG);
    expect(reused).toBe(false);
    const [o] = await t.db.select().from(orders).where(eq(orders.id, orderId));
    expect(o!.totalCents).toBe(3 * 45000);
    expect(await t.db.select().from(orderLines).where(eq(orderLines.orderId, orderId))).toMatchObject([{ quantity: 3, buyerIncluded: true, unitCents: 45000 }]);
    const rs = await t.db.select().from(orderRecipients).where(eq(orderRecipients.orderId, orderId));
    expect(rs.map((r) => r.email).sort()).toEqual(["one@example.invalid", "two@example.invalid"]);
    expect(rs.every((r) => r.tokenHash === null)).toBe(true); // no link before payment

    expect(await startCheckout(b.ctx, b.actor, "course", c.id, people, CONFIG)).toEqual({ orderId, reused: true });
    // Someone else in the list is a different order.
    const other = await startCheckout(b.ctx, b.actor, "course", c.id, [people[0]!, people[1]!], CONFIG);
    expect(other.orderId).not.toBe(orderId);
  });

  it("only for others: the buyer gets no place; a buyer who has the course can't add themselves", async () => {
    const c = await course();
    const b = await person();
    const { orderId } = await startCheckout(b.ctx, b.actor, "course", c.id, [{ name: "Fake Person", email: "p@example.invalid" }], CONFIG);
    expect(await t.db.select().from(orderLines).where(eq(orderLines.orderId, orderId))).toMatchObject([{ quantity: 1, buyerIncluded: false }]);

    await t.db.insert(enrolments).values({ userId: b.user.id, cohortId: c.cohortId });
    const offer = await getCheckoutOffer(b.ctx, b.actor, "course", c.id, CONFIG);
    expect(offer).toMatchObject({ iHaveAll: true, myCents: 0, personCents: 45000 });
    await expect(
      startCheckout(b.ctx, b.actor, "course", c.id, [{ name: "Me", email: b.user.email }, { name: "Fake", email: "f@example.invalid" }], CONFIG),
    ).rejects.toThrow(/already have this course/);
  });

  it("checks the rows again on the server: at most 20 people, no repeated emails", async () => {
    const c = await course();
    const b = await person();
    const many = Array.from({ length: 21 }, (_, i) => ({ name: `P${i}`, email: `p${i}@example.invalid` }));
    await expect(startCheckout(b.ctx, b.actor, "course", c.id, many, CONFIG)).rejects.toThrow("Choose between 1 and 20 places.");
    await expect(
      startCheckout(b.ctx, b.actor, "course", c.id, [{ name: "A", email: "a@example.invalid" }, { name: "B", email: "A@example.invalid" }], CONFIG),
    ).rejects.toThrow(/highlighted row/);
    await expect(startCheckout(makeCtx(t.db), null, "course", c.id, many.slice(0, 1), CONFIG)).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("bundles: the buyer pays only for the rest; everyone else pays for every course", async () => {
    const a = await course({ priceCents: 45000 });
    const z = await course({ priceCents: 90000 });
    const [bundle] = await t.db.insert(bundles).values({ title: `Fake bundle ${tag()}`, status: "active" }).returning();
    await t.db.insert(bundleCourses).values([
      { bundleId: bundle!.id, qualificationId: a.id, sortOrder: 0 },
      { bundleId: bundle!.id, qualificationId: z.id, sortOrder: 1 },
    ]);
    const b = await person();
    await t.db.insert(enrolments).values({ userId: b.user.id, cohortId: a.cohortId });
    const offer = await getCheckoutOffer(b.ctx, b.actor, "bundle", bundle!.id, CONFIG);
    expect(offer).toMatchObject({ personCents: 135000, myCents: 90000, iHave: [a.title], iHaveAll: false });

    const { orderId } = await startCheckout(
      b.ctx,
      b.actor,
      "bundle",
      bundle!.id,
      [{ name: "Me", email: b.user.email }, { name: "Fake Person", email: "fp@example.invalid" }],
      CONFIG,
    );
    const [o] = await t.db.select().from(orders).where(eq(orders.id, orderId));
    expect(o!.totalCents).toBe(90000 + 135000);
    const lines = await t.db.select().from(orderLines).where(eq(orderLines.orderId, orderId));
    expect(lines.map((l) => [l.qualificationId, l.quantity, l.buyerIncluded, l.bundleTitle]).sort()).toEqual(
      [
        [a.id, 1, false, bundle!.title],
        [z.id, 2, true, bundle!.title],
      ].sort(),
    );

    await payByItn(orderId);
    const email = memoryOutbox.find((m) => m.to === "fp@example.invalid")!;
    expect(email.subject).toBe(`${b.user.displayName} bought you a place on the ${bundle!.title} bundle`);
    expect(email.text).toContain(`It includes ${a.title} and ${z.title}.`);
  });
});

describe("paying, claim emails and claiming", () => {
  it("pays: the buyer is enrolled, each person gets one email with a 30-day link; only its hash is stored", async () => {
    const c = await course();
    const b = await person();
    const friend = await person();
    const { orderId } = await startCheckout(
      b.ctx,
      b.actor,
      "course",
      c.id,
      [{ name: "Me", email: b.user.email }, { name: "Fake Friend", email: friend.user.email }],
      CONFIG,
    );
    expect(await payByItn(orderId)).toEqual({ http: 200, outcome: "paid" });

    expect((await enrolmentOf(b.user.id, c.cohortId))?.status).toBe("active");
    expect(await enrolmentOf(friend.user.id, c.cohortId)).toBeUndefined();
    expect(memoryOutbox.map((m) => m.to).sort()).toEqual([b.user.email, friend.user.email].sort());
    const confirmation = memoryOutbox.find((m) => m.to === b.user.email)!;
    expect(confirmation.text).toContain("We've emailed the person you bought for a link to claim their place");
    const claim = memoryOutbox.find((m) => m.to === friend.user.email)!;
    expect(claim.subject).toBe(`${b.user.displayName} bought you a place on ${c.title}`);
    expect(claim.text).toContain("Hi Fake Friend,");
    const token = tokenFor(friend.user.email);
    const [r] = await t.db.select().from(orderRecipients).where(eq(orderRecipients.orderId, orderId));
    expect(r!.tokenHash).toBe(sha256Hex(token));
    expect(r!.tokenHash).not.toContain(token);
    expect(r!.tokenExpiresAt!.getTime() - r!.emailSentAt!.getTime()).toBeGreaterThan(CLAIM_TTL_MS - 60_000);

    const view = await getOwnOrder(b.ctx, b.actor, orderId);
    expect(view!.myPlaces).toMatchObject([{ status: "placed" }]);
    expect(view!.people).toMatchObject([{ name: "Fake Friend", places: [{ status: "waiting" }], canResend: true, canGive: true }]);

    // Signed out, the link says whose place it is without showing the email.
    expect(await lookupClaim(b.ctx, token, null)).toMatchObject({
      state: "open",
      buyerName: b.user.displayName,
      what: c.title,
      maskedEmail: maskEmail(friend.user.email),
      forViewer: false,
    });
    // Someone else signed in can't claim it.
    const stranger = await person();
    await expect(claimByToken(stranger.ctx, stranger.actor, token)).rejects.toMatchObject({ code: "email" });

    // The invited person claims: enrolled on the open cohort.
    const recipientId = await claimByToken(friend.ctx, friend.actor, token);
    expect((await enrolmentOf(friend.user.id, c.cohortId))?.status).toBe("active");
    expect(await getClaimResult(friend.ctx, friend.actor, recipientId)).toMatchObject({
      buyerName: b.user.displayName,
      claimed: [{ qualificationId: c.id, placed: true }],
      returned: [],
    });
    expect(await getClaimResult(stranger.ctx, stranger.actor, recipientId)).toBeNull();
    // Claiming again is harmless; the spent link now says "claimed".
    expect(await claimPlaces(friend.ctx, friend.actor, recipientId)).toEqual({ claimed: 0, returned: 0 });
    expect(await lookupClaim(friend.ctx, token, null)).toMatchObject({ state: "gone" });
    expect((await getOwnOrder(b.ctx, b.actor, orderId))!.people[0]).toMatchObject({ places: [{ status: "claimed" }], canResend: false, canGive: false });
    expect(await auditActions(t.db, friend.user.id)).toContain("order.place.claimed");
  });

  it("the place waits on Home for the invited email (any case), so a lost email doesn't matter", async () => {
    const c = await course({ kind: "accredited", priceCents: 1_800_000 });
    const b = await person();
    const friend = await person();
    const { orderId } = await startCheckout(b.ctx, b.actor, "course", c.id, [{ name: "Fake Friend", email: friend.user.email.toUpperCase() }], CONFIG);
    await payByItn(orderId);
    const waiting = await listWaitingPlaces(friend.ctx, friend.actor);
    expect(waiting).toMatchObject([{ buyerName: b.user.displayName, what: c.title }]);
    expect(await listWaitingPlaces(b.ctx, b.actor)).toEqual([]);

    expect(await claimPlaces(friend.ctx, friend.actor, waiting[0]!.recipientId)).toEqual({ claimed: 1, returned: 0 });
    // Accredited: a paid seat waiting for staff, like buying it yourself.
    const [seat] = await t.db.select().from(seats).where(eq(seats.userId, friend.user.id));
    expect(seat).toMatchObject({ status: "claimed", qualificationId: c.id });
    expect(await listWaitingPlaces(friend.ctx, friend.actor)).toEqual([]);
  });

  it("someone who already has the course: that place goes back to the buyer, who gives it to someone else", async () => {
    const c = await course();
    const b = await person();
    const has = await person();
    await t.db.insert(enrolments).values({ userId: has.user.id, cohortId: c.cohortId });
    const { orderId } = await startCheckout(b.ctx, b.actor, "course", c.id, [{ name: "Fake Has", email: has.user.email }], CONFIG);
    await payByItn(orderId);
    const recipientId = await claimByToken(has.ctx, has.actor, tokenFor(has.user.email));
    expect(await getClaimResult(has.ctx, has.actor, recipientId)).toMatchObject({ claimed: [], returned: [c.title] });

    let view = await getOwnOrder(b.ctx, b.actor, orderId);
    expect(view!.people[0]).toMatchObject({ places: [{ status: "returned" }], canResend: false, canGive: true });

    const next = await person();
    memoryOutbox.length = 0;
    const given = await giveToSomeoneElse(b.ctx, b.actor, orderId, recipientId, { name: "Fake Next", email: next.user.email });
    expect(given.emailed).toBe(true);
    expect(memoryOutbox.map((m) => m.to)).toEqual([next.user.email]);
    view = await getOwnOrder(b.ctx, b.actor, orderId);
    expect(view!.people.map((p) => [p.name, p.places[0]!.status])).toEqual([["Fake Next", "waiting"]]);
    await claimByToken(next.ctx, next.actor, tokenFor(next.user.email));
    expect((await enrolmentOf(next.user.id, c.cohortId))?.status).toBe("active");
  });

  it("Give to someone else stops the old link at once and doesn't email the old person; only the buyer can", async () => {
    const c = await course();
    const b = await person();
    const first = await person();
    const second = await person();
    const { orderId } = await startCheckout(b.ctx, b.actor, "course", c.id, [{ name: "Fake First", email: first.user.email }], CONFIG);
    await payByItn(orderId);
    const oldToken = tokenFor(first.user.email);
    const [r] = await t.db.select().from(orderRecipients).where(eq(orderRecipients.orderId, orderId));

    await expect(giveToSomeoneElse(first.ctx, first.actor, orderId, r!.id, { name: "X", email: "x@example.invalid" })).rejects.toMatchObject({ code: "gone" });
    await expect(giveToSomeoneElse(b.ctx, b.actor, orderId, r!.id, { name: "Same", email: first.user.email })).rejects.toThrow(/Resend email/);

    memoryOutbox.length = 0;
    await giveToSomeoneElse(b.ctx, b.actor, orderId, r!.id, { name: "Fake Second", email: second.user.email });
    expect(memoryOutbox.map((m) => m.to)).toEqual([second.user.email]);
    expect(await lookupClaim(first.ctx, oldToken, first.actor)).toEqual({ state: "gone" });
    await expect(claimByToken(first.ctx, first.actor, oldToken)).rejects.toMatchObject({ code: "gone" });
    await expect(claimPlaces(first.ctx, first.actor, r!.id)).rejects.toMatchObject({ code: "gone" });
    expect(await listWaitingPlaces(first.ctx, first.actor)).toEqual([]);
    expect(await auditActions(t.db, b.user.id)).toContain("order.place.reassigned");
  });

  it("Resend email: a fresh link (the old one stops), at most once a minute", async () => {
    const c = await course();
    let clock = Date.now();
    const b = await person(() => new Date(clock));
    const friend = await person(() => new Date(clock));
    const { orderId } = await startCheckout(b.ctx, b.actor, "course", c.id, [{ name: "Fake Friend", email: friend.user.email }], CONFIG);
    await fulfilOrder(b.ctx, orderId, `pf-${tag()}`);
    await runOrderHousekeeping(b.ctx); // the daily job sends claim emails that weren't sent
    const first = tokenFor(friend.user.email);
    const [r] = await t.db.select().from(orderRecipients).where(eq(orderRecipients.orderId, orderId));

    await expect(resendClaim(b.ctx, b.actor, orderId, r!.id)).rejects.toThrow(/a moment ago/);
    clock += 2 * 60_000;
    await resendClaim(b.ctx, b.actor, orderId, r!.id);
    const second = tokenFor(friend.user.email);
    expect(second).not.toBe(first);
    expect(await lookupClaim(b.ctx, first, null)).toEqual({ state: "gone" });
    expect(await lookupClaim(b.ctx, second, null)).toMatchObject({ state: "open" });
    await expect(resendClaim(friend.ctx, friend.actor, orderId, r!.id)).rejects.toMatchObject({ code: "gone" });
  });

  it("after 30 days the link stops and nothing is sent; Resend brings it back", async () => {
    const c = await course();
    let clock = Date.now();
    const b = await person(() => new Date(clock));
    const friend = await person(() => new Date(clock));
    const { orderId } = await startCheckout(b.ctx, b.actor, "course", c.id, [{ name: "Fake Friend", email: friend.user.email }], CONFIG);
    await payByItn(orderId);
    const token = tokenFor(friend.user.email);
    clock += 31 * DAY;
    memoryOutbox.length = 0;
    expect((await runOrderHousekeeping(b.ctx)).claimEmails).toBe(0);
    expect(memoryOutbox).toHaveLength(0);
    expect(await lookupClaim(friend.ctx, token, friend.actor)).toMatchObject({ state: "expired" });
    await expect(claimByToken(friend.ctx, friend.actor, token)).rejects.toMatchObject({ code: "expired" });
    expect(await listWaitingPlaces(friend.ctx, friend.actor)).toEqual([]);
    expect((await getOwnOrder(b.ctx, b.actor, orderId))!.people[0]!.places[0]!.status).toBe("expired");

    const [r] = await t.db.select().from(orderRecipients).where(eq(orderRecipients.orderId, orderId));
    await resendClaim(b.ctx, b.actor, orderId, r!.id);
    await claimByToken(friend.ctx, friend.actor, tokenFor(friend.user.email));
    expect((await enrolmentOf(friend.user.id, c.cohortId))?.status).toBe("active");
  });

  it("refunding the order withdraws unclaimed places too: their links stop working", async () => {
    const c = await course();
    const b = await person();
    const friend = await person();
    const admin = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
    const { actor: adminActor } = await actorFor(b.ctx, admin.id);
    const { orderId } = await startCheckout(b.ctx, b.actor, "course", c.id, [{ name: "Me", email: b.user.email }, { name: "Fake Friend", email: friend.user.email }], CONFIG);
    await payByItn(orderId);
    expect(await markOrderRefunded(b.ctx, adminActor, orderId, "Fake refund reason")).toEqual({ seats: 2, enrolments: 1 });
    const token = tokenFor(friend.user.email);
    expect(await lookupClaim(friend.ctx, token, friend.actor)).toMatchObject({ state: "withdrawn" });
    await expect(claimByToken(friend.ctx, friend.actor, token)).rejects.toMatchObject({ code: "withdrawn" });
    expect(await listWaitingPlaces(friend.ctx, friend.actor)).toEqual([]);
  });
});

describe("SDP admins: Move a claimed place", () => {
  it("withdraws the holder's enrolment (progress kept), frees the place and emails the new person", async () => {
    const c = await course();
    const b = await person();
    const holder = await person();
    const next = await person();
    const admin = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
    const { actor: adminActor } = await actorFor(b.ctx, admin.id);
    const { orderId } = await startCheckout(b.ctx, b.actor, "course", c.id, [{ name: "Fake Holder", email: holder.user.email }], CONFIG);
    await payByItn(orderId);
    await claimByToken(holder.ctx, holder.actor, tokenFor(holder.user.email));
    const [seat] = await t.db.select().from(seats).where(eq(seats.userId, holder.user.id));
    expect(seat!.status).toBe("placed");

    await expect(movePlace(b.ctx, b.actor, seat!.id, { name: "X", email: "x@example.invalid" }, "Not allowed")).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(movePlace(b.ctx, adminActor, seat!.id, { name: "X", email: "x@example.invalid" }, "no")).rejects.toThrow(/reason/);

    memoryOutbox.length = 0;
    expect(await movePlace(b.ctx, adminActor, seat!.id, { name: "Fake Next", email: next.user.email }, "Fake: left the company")).toEqual({ orderId, emailed: true });
    expect((await enrolmentOf(holder.user.id, c.cohortId))?.status).toBe("withdrawn");
    expect(memoryOutbox.map((m) => m.to)).toEqual([next.user.email]);
    const view = await getOrderForAdmin(b.ctx, adminActor, orderId);
    // The old holder has no place left on the order, so only the new person is listed.
    expect(view!.people.map((p) => [p.name, p.places.map((pl) => pl.status), p.moveReason])).toEqual([
      ["Fake Next", ["waiting"], "Fake: left the company"],
    ]);
    // An unclaimed place can't be moved by an admin (the buyer gives it away).
    await expect(movePlace(b.ctx, adminActor, seat!.id, { name: "Y", email: "y@example.invalid" }, "Fake reason")).rejects.toThrow(/Only a claimed place/);
    // The buyer never sees the admin's reason.
    expect((await getOwnOrder(b.ctx, b.actor, orderId))!.people[0]!.moveReason).toBeNull();

    await claimByToken(next.ctx, next.actor, tokenFor(next.user.email));
    expect((await enrolmentOf(next.user.id, c.cohortId))?.status).toBe("active");
    expect(await auditActions(t.db, admin.id)).toContain("admin.order.place_moved");
    const [r] = await t.db.select().from(orderRecipients).where(eq(orderRecipients.email, next.user.email));
    expect(r!.claimedUserId).toBe(next.user.id);
  });
});
