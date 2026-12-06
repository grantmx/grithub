import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { authTokens, cohorts, enrolments, learnerIdentities, qualifications, users } from "db";
import { checkIdentity } from "@/lib/learnerIdentity";
import { PASSPORT_COUNTRIES, passportCountryOptions } from "@/lib/countries";
import { AccessDeniedError } from "@/lib/server/auth";
import { memoryOutbox } from "@/lib/server/email";
import { EnrolError, enrolInShortCourse } from "@/lib/server/enrolment";
import { IdentityError, identityFor, saveOwnIdentity } from "@/lib/server/learnerIdentity";
import { acceptNotice } from "@/lib/server/onboarding";
import { getSetupState, setupComplete } from "@/lib/server/setupState";
import { SignupError, requestSignup } from "@/lib/server/signup";
import { CURRENT_NOTICE } from "@/lib/popia";
import { actorFor, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

/** Open sign-up, short-course setup and self-enrolment (ADR-022). All data is made up. */

// A valid (fake) SA ID number: 1 Jan 1990, checksum digit correct.
const SA_ID = "9001015800088";

describe("certificate details (pure)", () => {
  it("accepts a valid SA ID and cleans the name", () => {
    expect(checkIdentity({ fullName: "  Thandi   Mokoena ", idType: "sa_id", idNumber: "900101 5800 088", passportCountry: "" })).toEqual({
      values: { fullName: "Thandi Mokoena", idType: "sa_id", idNumber: SA_ID, passportCountry: null },
    });
  });

  it("rejects a bad SA ID, a missing type and a short name", () => {
    const r = checkIdentity({ fullName: "T", idType: "", idNumber: "123", passportCountry: "" });
    expect("errors" in r && Object.keys(r.errors).sort()).toEqual(["fullName", "idType"]);
    const bad = checkIdentity({ fullName: "Thandi Mokoena", idType: "sa_id", idNumber: "9001015800085", passportCountry: "" });
    expect("errors" in bad && bad.errors.idNumber).toMatch(/isn't valid/);
  });

  it("a passport needs 5 to 20 letters or digits and its country", () => {
    expect(checkIdentity({ fullName: "Ana Silva", idType: "passport", idNumber: "ab 12345", passportCountry: "mz" })).toEqual({
      values: { fullName: "Ana Silva", idType: "passport", idNumber: "AB12345", passportCountry: "MZ" },
    });
    const r = checkIdentity({ fullName: "Ana Silva", idType: "passport", idNumber: "A1", passportCountry: "XX" });
    expect("errors" in r && Object.keys(r.errors).sort()).toEqual(["idNumber", "passportCountry"]);
  });

  it("country list: neighbours first, real codes only", () => {
    const opts = passportCountryOptions();
    expect(opts.slice(0, 2).map((o) => o.code)).toEqual(["ZA", "ZW"]);
    expect(opts).toHaveLength(PASSPORT_COUNTRIES.length);
    expect(PASSPORT_COUNTRIES).not.toContain("EU");
    expect(opts.find((o) => o.code === "NA")?.name).toBe("Namibia");
  });
});

describe("setupComplete", () => {
  const base = { status: "active" as const, noticeCurrent: true, isLearner: false, qctoConsentCurrent: false, profileConfirmed: false, shortCourseLearner: false, identityConfirmed: false };
  it("short-course learners need certificate details, not the QCTO profile", () => {
    expect(setupComplete({ ...base, shortCourseLearner: true })).toBe(false);
    expect(setupComplete({ ...base, shortCourseLearner: true, identityConfirmed: true })).toBe(true);
    expect(setupComplete({ ...base, isLearner: true, shortCourseLearner: true, identityConfirmed: true })).toBe(false);
    expect(setupComplete({ ...base, isLearner: true, qctoConsentCurrent: true, profileConfirmed: true })).toBe(true);
    expect(setupComplete(base)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(async () => {
  await t?.teardown();
});

let n = 0;
const tag = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

async function course(opts: { kind?: "accredited" | "short_course"; status?: "draft" | "active"; priceCents?: number | null; open?: boolean } = {}) {
  const kind = opts.kind ?? "short_course";
  const [q] = await t.db
    .insert(qualifications)
    .values({
      kind,
      title: `Fake course ${tag()}`,
      status: opts.status ?? "active",
      priceCents: opts.priceCents ?? null,
      ...(kind === "accredited" ? { curriculumCode: `C-${tag()}`, nqfLevel: 4 } : {}),
    })
    .returning();
  if (opts.open ?? true) {
    await t.db.insert(cohorts).values(
      kind === "short_course"
        ? { qualificationId: q!.id, name: "Open enrolment", startsOn: "2026-01-01", openEnrolment: true }
        : { qualificationId: q!.id, name: "Intake", startsOn: "2026-01-01", endsOn: "2026-12-31" },
    );
  }
  return q!;
}

describe("open sign-up", () => {
  beforeEach(() => {
    memoryOutbox.length = 0;
  });

  it("creates an invited account and emails a one-time setup link", async () => {
    const email = `new.${tag()}@example.invalid`;
    await requestSignup(makeCtx(t.db), { name: " Fake  Person ", email: email.toUpperCase() });
    const [u] = await t.db.select().from(users).where(eq(users.email, email));
    expect(u).toMatchObject({ displayName: "Fake Person", status: "invited" });
    const tokens = await t.db.select().from(authTokens).where(and(eq(authTokens.userId, u!.id), eq(authTokens.purpose, "invitation")));
    expect(tokens).toHaveLength(1);
    expect(memoryOutbox).toHaveLength(1);
    expect(memoryOutbox[0]!.link).toMatch(/\/setup\/[^/]+$/);
  });

  it("an existing account gets a sign-in link and no new account; a deactivated one gets nothing", async () => {
    const existing = await makeUser(t.db);
    const [row] = await t.db.select({ email: users.email }).from(users).where(eq(users.id, existing.id));
    await requestSignup(makeCtx(t.db), { name: "Someone Else", email: row!.email });
    expect(memoryOutbox).toHaveLength(1);
    expect(memoryOutbox[0]!.link).toMatch(/\/auth\/link\//);
    expect((await t.db.select().from(users).where(eq(users.email, row!.email))).length).toBe(1);

    memoryOutbox.length = 0;
    const gone = await makeUser(t.db, { status: "suspended" });
    const [g] = await t.db.select({ email: users.email }).from(users).where(eq(users.id, gone.id));
    await requestSignup(makeCtx(t.db), { name: "Gone Person", email: g!.email });
    expect(memoryOutbox).toHaveLength(0);
  });

  it("checks the name and email, and limits repeated sign-ups for one address", async () => {
    await expect(requestSignup(makeCtx(t.db), { name: "X", email: "a@example.invalid" })).rejects.toBeInstanceOf(SignupError);
    await expect(requestSignup(makeCtx(t.db), { name: "Fake Person", email: "not-an-email" })).rejects.toBeInstanceOf(SignupError);
    const email = `limit.${tag()}@example.invalid`;
    for (let i = 0; i < 3; i++) await requestSignup(makeCtx(t.db), { name: "Fake Person", email });
    await expect(requestSignup(makeCtx(t.db), { name: "Fake Person", email })).rejects.toThrow();
  });
});

describe("self-enrolment and the setup gate", () => {
  it("enrols on a free published short course, once; setup then asks for certificate details", async () => {
    const c = await course();
    const u = await makeUser(t.db);
    const ctx = makeCtx(t.db);
    const before = (await actorFor(ctx, u.id)).actor;
    expect(before.setupComplete).toBe(true);

    const first = await enrolInShortCourse(ctx, before, c.id);
    expect(first.created).toBe(true);
    expect(await enrolInShortCourse(ctx, before, c.id)).toEqual({ enrolmentId: first.enrolmentId, created: false });

    const after = (await actorFor(ctx, u.id)).actor;
    expect(after.setupComplete).toBe(false);
    const state = await getSetupState(ctx, u.id);
    expect(state).toMatchObject({ isLearner: false, shortCourseLearner: true, identityConfirmed: false });

    await expect(saveOwnIdentity(ctx, after, { fullName: "Fake Learner", idType: "sa_id", idNumber: "123", passportCountry: "" })).rejects.toBeInstanceOf(IdentityError);
    await saveOwnIdentity(ctx, after, { fullName: "Fake Learner", idType: "sa_id", idNumber: SA_ID, passportCountry: "" });
    expect((await actorFor(ctx, u.id)).actor.setupComplete).toBe(true);
    expect(await identityFor(ctx, u.id)).toEqual({ fullName: "Fake Learner", idType: "sa_id", idNumber: SA_ID, passportCountry: null, confirmed: true });
    const [raw] = await t.db.select().from(learnerIdentities).where(eq(learnerIdentities.userId, u.id));
    expect(Buffer.from(raw!.idEnc).toString("latin1")).not.toContain(SA_ID);
  });

  it("a short-course learner accepts the notice without the QCTO sharing consent", async () => {
    const c = await course();
    const u = await makeUser(t.db, { setupComplete: false, status: "active" });
    const ctx = makeCtx(t.db);
    const actor = (await actorFor(ctx, u.id)).actor;
    await enrolInShortCourse(ctx, { ...actor, setupComplete: true }, c.id);
    await acceptNotice(ctx, actor, { version: CURRENT_NOTICE.version, accepted: true });
  });

  it("refuses accredited, draft, paid and closed courses", async () => {
    const u = await makeUser(t.db);
    const ctx = makeCtx(t.db);
    const actor = (await actorFor(ctx, u.id)).actor;
    for (const c of [
      await course({ kind: "accredited" }),
      await course({ status: "draft" }),
      await course({ priceCents: 45_000 }),
      await course({ open: false }),
    ]) {
      await expect(enrolInShortCourse(ctx, actor, c.id)).rejects.toBeInstanceOf(EnrolError);
    }
    await expect(enrolInShortCourse(ctx, null, (await course()).id)).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("a withdrawn learner who enrols again is active again", async () => {
    const c = await course();
    const u = await makeUser(t.db);
    const ctx = makeCtx(t.db);
    const actor = (await actorFor(ctx, u.id)).actor;
    const { enrolmentId } = await enrolInShortCourse(ctx, actor, c.id);
    await t.db.update(enrolments).set({ status: "withdrawn" }).where(eq(enrolments.id, enrolmentId));
    await enrolInShortCourse(ctx, actor, c.id);
    const [e] = await t.db.select().from(enrolments).where(eq(enrolments.id, enrolmentId));
    expect(e!.status).toBe("active");
  });
});
