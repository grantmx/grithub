import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog, authTokens, enrolments, roleGrants, users } from "db";
import { AccessDeniedError } from "@/lib/server/auth";
import { memoryOutbox } from "@/lib/server/email";
import { OnboardingError, resendInvitation, updatePersonDetails } from "@/lib/server/onboarding";
import { grantRole, inviteStaff, listStaff, revokeRole } from "@/lib/server/staff";
import { grantLabel, groupGrantsByRole } from "@/lib/staffRoles";
import { actorFor, createTestDb, makeCohort, makeCtx, makeUser, type TestDb } from "./helpers";

// Admin → People → Staff (design.md S8; §14, 2026-12-06). All data is fake.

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
const fakeEmail = () => `staff.${Date.now()}.${n++}@example.invalid`;

async function admin() {
  const user = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
  const ctx = makeCtx(t.db);
  return { ctx, user, actor: (await actorFor(ctx, user.id)).actor };
}

const grantsOf = (userId: string) =>
  t.db.select().from(roleGrants).where(eq(roleGrants.userId, userId));

describe("inviteStaff", () => {
  it("creates an invited account, the grants and a setup link; audit holds ids only", async () => {
    const { ctx, actor, user: a } = await admin();
    const c1 = await makeCohort(t.db);
    const c2 = await makeCohort(t.db);
    const email = fakeEmail();
    const res = await inviteStaff(ctx, actor, {
      name: "Fake Facilitator",
      email,
      role: "facilitator",
      cohorts: [c1.id, c2.id],
    });
    expect(res).toMatchObject({ ok: true, invited: true, replaced: 0 });
    if (!res.ok) return;
    const [u] = await t.db.select().from(users).where(eq(users.id, res.userId));
    expect(u!.status).toBe("invited");
    const grants = await grantsOf(res.userId);
    expect(grants.map((g) => g.cohortId).sort()).toEqual([c1.id, c2.id].sort());
    expect(grants.every((g) => g.role === "facilitator" && g.grantedBy === a.id)).toBe(true);
    expect(memoryOutbox).toHaveLength(1);
    expect(memoryOutbox[0]!.link).toMatch(/\/setup\//);
    const tokens = await t.db.select().from(authTokens).where(eq(authTokens.userId, res.userId));
    expect(tokens).toHaveLength(1);
    expect(tokens[0]!.cohortId).toBeNull();

    const audit = await t.db.select().from(auditLog).where(eq(auditLog.actorId, a.id));
    const actions = audit.map((r) => r.action);
    expect(actions.filter((x) => x === "admin.role.granted")).toHaveLength(2);
    expect(actions).toContain("admin.invite.sent");
    const payloads = JSON.stringify(audit.map((r) => r.after));
    expect(payloads).not.toContain(email);
    expect(payloads).not.toContain("Fake Facilitator");
  });

  it("stores 'All cohorts' as one grant with no cohort", async () => {
    const { ctx, actor } = await admin();
    const res = await inviteStaff(ctx, actor, {
      name: "Fake Moderator",
      email: fakeEmail(),
      role: "moderator",
      cohorts: "all",
    });
    if (!res.ok) throw new Error("expected ok");
    const grants = await grantsOf(res.userId);
    expect(grants).toHaveLength(1);
    expect(grants[0]).toMatchObject({ role: "moderator", cohortId: null });
  });

  it("adds a role to an existing active account and sends a notice, not a setup link", async () => {
    const { ctx, actor } = await admin();
    const existing = await makeUser(t.db, { roles: ["facilitator"] });
    const res = await inviteStaff(ctx, actor, {
      name: "Ignored Name",
      email: existing.email.toUpperCase(),
      role: "moderator",
      cohorts: "all",
    });
    expect(res).toMatchObject({ ok: true, invited: false, userId: existing.id });
    expect(memoryOutbox).toHaveLength(1);
    expect(memoryOutbox[0]!.subject).toMatch(/New access/);
    expect(memoryOutbox[0]!.link).not.toMatch(/\/setup\//);
    const tokens = await t.db.select().from(authTokens).where(eq(authTokens.userId, existing.id));
    expect(tokens).toHaveLength(0);
    // The display name is never overwritten by the invite form.
    const [u] = await t.db.select().from(users).where(eq(users.id, existing.id));
    expect(u!.displayName).toBe(existing.displayName);
  });

  it("refuses a role that already exists", async () => {
    const { ctx, actor } = await admin();
    const existing = await makeUser(t.db, { roles: ["sdp_admin"] });
    await expect(
      inviteStaff(ctx, actor, { name: "X", email: existing.email, role: "sdp_admin", cohorts: [] }),
    ).rejects.toThrow("already have that role");
  });

  it("validates role rules", async () => {
    const { ctx, actor } = await admin();
    const c = await makeCohort(t.db);
    const base = { name: "Fake Person", email: fakeEmail() };
    await expect(
      inviteStaff(ctx, actor, { ...base, role: "external_evaluator", cohorts: [] }),
    ).rejects.toThrow(/last day/);
    await expect(
      inviteStaff(ctx, actor, { ...base, role: "external_evaluator", cohorts: [], expiresOn: "2000-01-01" }),
    ).rejects.toThrow(/today or later/);
    await expect(inviteStaff(ctx, actor, { ...base, role: "assessor", cohorts: "all" })).rejects.toThrow(
      /specific cohorts/,
    );
    await expect(inviteStaff(ctx, actor, { ...base, role: "facilitator", cohorts: [] })).rejects.toThrow(
      /at least one cohort/,
    );
    await expect(inviteStaff(ctx, actor, { ...base, role: "super_admin", cohorts: [] })).rejects.toThrow(
      /Choose a role/,
    );
    await expect(
      inviteStaff(ctx, actor, { ...base, email: "not-an-email", role: "facilitator", cohorts: [c.id] }),
    ).rejects.toThrow(/valid email/);
    // Nothing was created by the failed attempts.
    const [u] = await t.db.select().from(users).where(eq(users.email, base.email));
    expect(u).toBeUndefined();
  });

  it("ignores cohorts for global roles and time-boxes evaluators", async () => {
    const { ctx, actor } = await admin();
    const c = await makeCohort(t.db);
    const res = await inviteStaff(ctx, actor, {
      name: "Fake Evaluator",
      email: fakeEmail(),
      role: "external_evaluator",
      cohorts: [c.id],
      expiresOn: "2099-12-31",
    });
    if (!res.ok) throw new Error("expected ok");
    const [g] = await grantsOf(res.userId);
    expect(g).toMatchObject({ role: "external_evaluator", cohortId: null });
    expect(g!.expiresAt!.toISOString()).toBe("2099-12-31T23:59:59.999Z");
  });

  it("refuses a staff role in a cohort where they're a learner", async () => {
    const { ctx, actor } = await admin();
    const c = await makeCohort(t.db);
    const learner = await makeUser(t.db, { cohortId: c.id });
    await expect(
      inviteStaff(ctx, actor, { name: "X", email: learner.email, role: "facilitator", cohorts: [c.id] }),
    ).rejects.toThrow(/enrolled as a learner/);
  });

  it("asks before replacing a cohort's assessor, then swaps atomically", async () => {
    const { ctx, actor, user: a } = await admin();
    const c = await makeCohort(t.db);
    const current = await makeUser(t.db, { roles: ["assessor"], cohortId: undefined });
    await t.db.delete(roleGrants).where(eq(roleGrants.userId, current.id));
    await t.db.insert(roleGrants).values({ userId: current.id, role: "assessor", cohortId: c.id });

    const input = { name: "Fake New Assessor", email: fakeEmail(), role: "assessor", cohorts: [c.id] };
    const first = await inviteStaff(ctx, actor, input);
    expect(first).toEqual({
      ok: false,
      needsConfirm: [{ cohortId: c.id, cohortName: c.name, currentName: current.displayName }],
    });
    // Nothing written yet: no new account, no email.
    expect(memoryOutbox).toHaveLength(0);
    const [none] = await t.db.select().from(users).where(eq(users.email, input.email));
    expect(none).toBeUndefined();

    const second = await inviteStaff(ctx, actor, { ...input, replaceAssessor: true });
    expect(second).toMatchObject({ ok: true, replaced: 1 });
    if (!second.ok) return;
    const assessors = await t.db
      .select()
      .from(roleGrants)
      .where(and(eq(roleGrants.role, "assessor"), eq(roleGrants.cohortId, c.id)));
    expect(assessors.map((g) => g.userId)).toEqual([second.userId]);
    const revoked = await t.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, a.id), eq(auditLog.action, "admin.role.revoked")));
    expect(revoked).toHaveLength(1);
  });
});

describe("grantRole", () => {
  it("adds a role to an invited person without a second email", async () => {
    const { ctx, actor } = await admin();
    const res = await inviteStaff(ctx, actor, {
      name: "Fake Invitee",
      email: fakeEmail(),
      role: "facilitator",
      cohorts: "all",
    });
    if (!res.ok) throw new Error("expected ok");
    memoryOutbox.length = 0;
    const c = await makeCohort(t.db);
    const added = await grantRole(ctx, actor, res.userId, { role: "assessor", cohorts: [c.id] });
    expect(added).toMatchObject({ ok: true });
    expect(memoryOutbox).toHaveLength(0);
    expect((await grantsOf(res.userId)).map((g) => g.role).sort()).toEqual(["assessor", "facilitator"]);
  });

  it("refuses a deactivated account", async () => {
    const { ctx, actor } = await admin();
    const gone = await makeUser(t.db, { status: "suspended" });
    await expect(grantRole(ctx, actor, gone.id, { role: "moderator", cohorts: "all" })).rejects.toThrow(
      /deactivated/,
    );
  });
});

describe("revokeRole", () => {
  it("removes a grant and audits it", async () => {
    const { ctx, actor, user: a } = await admin();
    const f = await makeUser(t.db, { roles: ["facilitator", "moderator"] });
    const [g] = (await grantsOf(f.id)).filter((x) => x.role === "moderator");
    const res = await revokeRole(ctx, actor, { grantId: g!.id, deactivate: true });
    // Still a facilitator, so never deactivated.
    expect(res.deactivated).toBe(false);
    expect((await grantsOf(f.id)).map((x) => x.role)).toEqual(["facilitator"]);
    const audit = await t.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, a.id), eq(auditLog.action, "admin.role.revoked")));
    expect(audit[0]!.after).toMatchObject({ userId: f.id, role: "moderator" });
  });

  it("deactivates on the last role when asked", async () => {
    const { ctx, actor } = await admin();
    const f = await makeUser(t.db, { roles: ["facilitator"] });
    const [g] = await grantsOf(f.id);
    const res = await revokeRole(ctx, actor, { grantId: g!.id, deactivate: true });
    expect(res.deactivated).toBe(true);
    const [u] = await t.db.select().from(users).where(eq(users.id, f.id));
    expect(u!.status).toBe("suspended");
  });

  it("never deactivates someone still enrolled as a learner", async () => {
    const { ctx, actor } = await admin();
    const c = await makeCohort(t.db);
    const other = await makeCohort(t.db);
    const f = await makeUser(t.db, { cohortId: c.id });
    await t.db.insert(roleGrants).values({ userId: f.id, role: "facilitator", cohortId: other.id });
    const [g] = await grantsOf(f.id);
    const res = await revokeRole(ctx, actor, { grantId: g!.id, deactivate: true });
    expect(res.deactivated).toBe(false);
    const [u] = await t.db.select().from(users).where(eq(users.id, f.id));
    expect(u!.status).toBe("active");
    expect(await t.db.select().from(enrolments).where(eq(enrolments.userId, f.id))).toHaveLength(1);
  });

  it("won't remove your own SDP admin role", async () => {
    const { ctx, actor, user: a } = await admin();
    const [g] = await grantsOf(a.id);
    await expect(revokeRole(ctx, actor, { grantId: g!.id })).rejects.toThrow(/Another SDP admin/);
  });

  it("lets one admin remove another's SDP admin role", async () => {
    const { ctx, actor } = await admin();
    const other = await makeUser(t.db, { roles: ["sdp_admin"] });
    const [g] = await grantsOf(other.id);
    await revokeRole(ctx, actor, { grantId: g!.id });
    expect(await grantsOf(other.id)).toHaveLength(0);
  });

  it("refuses an unknown grant", async () => {
    const { ctx, actor } = await admin();
    await expect(
      revokeRole(ctx, actor, { grantId: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toBeInstanceOf(OnboardingError);
  });
});

describe("listStaff", () => {
  it("groups grants per person, tags pending invites and filters by role", async () => {
    const { ctx, actor } = await admin();
    const c = await makeCohort(t.db);
    const res = await inviteStaff(ctx, actor, {
      name: "Fake Listed Moderator",
      email: fakeEmail(),
      role: "moderator",
      cohorts: [c.id],
    });
    if (!res.ok) throw new Error("expected ok");
    await grantRole(ctx, actor, res.userId, { role: "facilitator", cohorts: "all" });

    const all = await listStaff(ctx, actor);
    const me = all.find((p) => p.userId === res.userId)!;
    expect(me.pending).toBe("invited");
    expect(me.grants.map((g) => grantLabel(g)).sort()).toEqual([
      "Facilitator · All cohorts",
      `Moderator · ${c.name}`,
    ]);
    const admins = await listStaff(ctx, actor, "sdp_admin");
    expect(admins.some((p) => p.userId === res.userId)).toBe(false);
    expect(admins.some((p) => p.userId === actor.userId)).toBe(true);
    const mods = await listStaff(ctx, actor, "moderator");
    expect(mods.some((p) => p.userId === res.userId)).toBe(true);
    expect(all.find((p) => p.userId === actor.userId)!.pending).toBeNull();
  });

  it("lists each cohort's course and start date, grouped by role for the roles modal", async () => {
    const { ctx, actor } = await admin();
    const c1 = await makeCohort(t.db);
    const c2 = await makeCohort(t.db);
    const res = await inviteStaff(ctx, actor, {
      name: "Fake Grouped Staff",
      email: fakeEmail(),
      role: "assessor",
      cohorts: [c1.id, c2.id],
    });
    if (!res.ok) throw new Error("expected ok");
    await grantRole(ctx, actor, res.userId, { role: "moderator", cohorts: "all" });
    await grantRole(ctx, actor, res.userId, { role: "moderator", cohorts: [c1.id] });

    const me = (await listStaff(ctx, actor)).find((p) => p.userId === res.userId)!;
    const cohortGrant = me.grants.find((g) => g.cohortId === c1.id)!;
    expect(cohortGrant.courseTitle).toEqual(expect.any(String));
    expect(cohortGrant.cohortStartsOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const sections = groupGrantsByRole(me.grants);
    expect(sections.map((s) => s.label)).toEqual(["Assessor", "Moderator"]);
    expect(sections[0]!.chip).toBe("Assessor · 2");
    expect(sections[1]!.chip).toBe("Moderator · All cohorts + 1");
    expect(sections[1]!.allCohorts).toBe(true);
    const listed = sections[0]!.courses.flatMap((c) => c.cohorts.map((k) => k.id));
    expect(listed).toHaveLength(2);
  });

  it("re-sends a staff invitation without a cohort", async () => {
    const { ctx, actor } = await admin();
    const res = await inviteStaff(ctx, actor, {
      name: "Fake Resend",
      email: fakeEmail(),
      role: "facilitator",
      cohorts: "all",
    });
    if (!res.ok) throw new Error("expected ok");
    memoryOutbox.length = 0;
    await resendInvitation(ctx, actor, res.userId, null);
    expect(memoryOutbox).toHaveLength(1);
    expect(memoryOutbox[0]!.link).toMatch(/\/setup\//);
  });
});

describe("access", () => {
  it("rejects non-admins and admins without a passkey", async () => {
    const fac = await makeUser(t.db, { roles: ["facilitator"], passkeys: 1 });
    const ctx = makeCtx(t.db);
    const { actor } = await actorFor(ctx, fac.id);
    const input = { name: "X", email: fakeEmail(), role: "facilitator", cohorts: "all" as const };
    await expect(inviteStaff(ctx, actor, input)).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(listStaff(ctx, actor)).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(grantRole(ctx, actor, fac.id, input)).rejects.toBeInstanceOf(AccessDeniedError);
    const [g] = await grantsOf(fac.id);
    await expect(revokeRole(ctx, actor, { grantId: g!.id })).rejects.toBeInstanceOf(AccessDeniedError);

    const noKey = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 0 });
    const { actor: noKeyActor } = await actorFor(ctx, noKey.id);
    await expect(inviteStaff(ctx, noKeyActor, input)).rejects.toMatchObject({
      decision: { result: "stepup" },
    });
    expect(memoryOutbox).toHaveLength(0);
  });
});

describe("grantLabel", () => {
  it("labels each kind of grant", () => {
    expect(grantLabel({ role: "assessor", cohortName: "2027-A", expiresAt: null })).toBe("Assessor · 2027-A");
    expect(grantLabel({ role: "moderator", cohortName: null, expiresAt: null })).toBe("Moderator · All cohorts");
    expect(grantLabel({ role: "sdp_admin", cohortName: null, expiresAt: null })).toBe("SDP admin");
    expect(
      grantLabel({ role: "external_evaluator", cohortName: null, expiresAt: "2026-12-12T23:59:59.999Z" }),
    ).toBe("External evaluator · until 12 Dec 2026");
    expect(
      grantLabel({ role: "external_evaluator", cohortName: null, expiresAt: null, expired: true }),
    ).toBe("External evaluator · expired");
  });
});

describe("updatePersonDetails (People → Edit details)", () => {
  it("fixes an invited person's email: old links stop working, a new invitation goes out; audit holds no values", async () => {
    const { ctx, actor, user: a } = await admin();
    const cohort = await makeCohort(t.db);
    const res = await inviteStaff(ctx, actor, {
      name: "Fake Typo",
      email: fakeEmail(),
      role: "facilitator",
      cohorts: [cohort.id],
    });
    if (!res.ok) throw new Error("expected ok");
    memoryOutbox.length = 0;
    const newEmail = fakeEmail();

    const r = await updatePersonDetails(ctx, actor, res.userId, { name: "Fake Fixed", email: newEmail });
    expect(r).toEqual({ nameChanged: true, emailChanged: true, reinvited: true });

    const [u] = await t.db.select().from(users).where(eq(users.id, res.userId));
    expect(u).toMatchObject({ displayName: "Fake Fixed", email: newEmail, status: "invited" });
    const tokens = await t.db.select().from(authTokens).where(eq(authTokens.userId, res.userId));
    expect(tokens.filter((x) => !x.revokedAt && !x.usedAt)).toHaveLength(1);
    expect(tokens.filter((x) => x.revokedAt)).toHaveLength(1);
    expect(memoryOutbox).toHaveLength(1);
    expect(memoryOutbox[0]!.to).toBe(newEmail);

    const audit = await t.db.select().from(auditLog).where(eq(auditLog.actorId, a.id));
    expect(audit.map((x) => x.action)).toContain("admin.user.details_updated");
    const payloads = JSON.stringify(audit.map((x) => x.after));
    expect(payloads).not.toContain(newEmail);
    expect(payloads).not.toContain("Fake Fixed");
  });

  it("renames an active person without emails or new links", async () => {
    const { ctx, actor } = await admin();
    const person = await makeUser(t.db, { roles: ["assessor"], passkeys: 1 });
    const r = await updatePersonDetails(ctx, actor, person.id, { name: "Fake Renamed", email: person.email });
    expect(r).toEqual({ nameChanged: true, emailChanged: false, reinvited: false });
    expect(memoryOutbox).toHaveLength(0);
  });

  it("refuses an email someone else uses, bad input, deactivated people and non-admins", async () => {
    const { ctx, actor } = await admin();
    const person = await makeUser(t.db, {});
    const other = await makeUser(t.db, {});
    await expect(
      updatePersonDetails(ctx, actor, person.id, { name: "Fake", email: other.email.toUpperCase() }),
    ).rejects.toThrow(OnboardingError);
    await expect(
      updatePersonDetails(ctx, actor, person.id, { name: "Fake", email: "not-an-email" }),
    ).rejects.toThrow(OnboardingError);
    await expect(
      updatePersonDetails(ctx, actor, person.id, { name: " ", email: person.email }),
    ).rejects.toThrow(OnboardingError);
    const gone = await makeUser(t.db, { status: "suspended" });
    await expect(
      updatePersonDetails(ctx, actor, gone.id, { name: "Fake", email: gone.email }),
    ).rejects.toThrow(OnboardingError);
    const facilitator = await makeUser(t.db, { roles: ["facilitator"], passkeys: 1 });
    const fActor = (await actorFor(ctx, facilitator.id)).actor;
    await expect(
      updatePersonDetails(ctx, fActor, person.id, { name: "Fake", email: person.email }),
    ).rejects.toThrow(AccessDeniedError);
  });
});
