import { eq } from "drizzle-orm";
import { zipSync } from "fflate";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditLog, qualifications } from "db";
import { SHORT_EXAMPLE_FOLDER, SHORT_EXAMPLE_PACKAGE } from "@/lib/contentImport/exampleShortCourse";
import { AccessDeniedError } from "@/lib/server/auth";
import { runPackageImport } from "@/lib/server/contentImportRun";
import { CoursePageError, coverForRequest, saveCoursePage } from "@/lib/server/coursePage";
import { evidenceStore } from "@/lib/server/evidenceStore";
import { actorFor, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

// Admin → Courses course page fields and re-imports (ADR-023; design.md §14,
// 2026-12-06). All content is made up.

let t: TestDb;
beforeAll(async () => {
  process.env.EVIDENCE_STORE = "memory";
  t = await createTestDb();
});
afterAll(async () => {
  delete process.env.EVIDENCE_STORE;
  await t?.teardown();
});

const store = () => evidenceStore({ ...process.env, EVIDENCE_STORE: "memory" });

async function person(roles: NonNullable<Parameters<typeof makeUser>[1]>["roles"] = []) {
  const user = await makeUser(t.db, { roles, passkeys: 1 });
  const ctx = makeCtx(t.db);
  return { user, ctx, actor: (await actorFor(ctx, user.id)).actor };
}

let n = 0;
async function course(kind: "short_course" | "accredited", status: "draft" | "active" = "active") {
  n += 1;
  const [q] = await t.db
    .insert(qualifications)
    .values(
      kind === "short_course"
        ? { kind, title: `Page course ${n}`, externalRef: `SC-page-${n}`, status }
        : { kind, title: `Page programme ${n}`, curriculumCode: `PAGE-${n}-${Date.now()}`, nqfLevel: 4, status },
    )
    .returning();
  return q!;
}

async function photo(seed: number) {
  const img = sharp({ create: { width: 900, height: 900, channels: 3, background: { r: seed, g: 90, b: 120 } } });
  return new Uint8Array(await img.png().toBuffer());
}

const base = { overview: "", coverAlt: "", coverFile: null, removeCover: false };
const row = async (id: string) => (await t.db.select().from(qualifications).where(eq(qualifications.id, id)))[0]!;

describe("saveCoursePage", () => {
  it("is for SDP admins and super admins only", async () => {
    const q = await course("short_course");
    for (const roles of [[], ["facilitator"], ["assessor"]] as const) {
      const { ctx, actor } = await person([...roles]);
      await expect(saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, overview: "Hi" })).rejects.toThrow(AccessDeniedError);
    }
    const { ctx, actor } = await person(["super_admin"]);
    expect((await saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, overview: "Hi" })).changed).toEqual(["overview"]);
  });

  it("saves cover, overview and price, marks them edited and audits ids only", async () => {
    const q = await course("short_course");
    const { user, ctx, actor } = await person(["sdp_admin"]);
    const r = await saveCoursePage(ctx, actor, {
      qualificationId: q.id,
      overview: "## Who it's for\n\nAnyone.\r\n",
      coverAlt: " A microphone ",
      coverFile: await photo(10),
      removeCover: false,
      price: { paid: true, rand: "450" },
    });
    expect(r.changed.sort()).toEqual(["cover", "overview", "price"]);
    const after = await row(q.id);
    expect(after).toMatchObject({ overview: "## Who it's for\n\nAnyone.", priceCents: 45000, coverAlt: "A microphone" });
    expect(after.coverBlobKey).toMatch(new RegExp(`^course-covers/${q.id}/[0-9a-f]{16}\\.webp$`));
    expect(after.coverEditedAt && after.overviewEditedAt && after.priceEditedAt).toBeTruthy();
    expect(await store().head(after.coverBlobKey!)).toMatchObject({ contentType: "image/webp" });

    const [audit] = await t.db.select().from(auditLog).where(eq(auditLog.actorId, user.id));
    expect(audit).toMatchObject({ action: "admin.course.page_updated", entityId: q.id });
    expect(JSON.stringify(audit!.after)).not.toMatch(/microphone|Anyone/);
  });

  it("replaces and removes covers, deleting the old image from storage", async () => {
    const q = await course("short_course");
    const { ctx, actor } = await person(["sdp_admin"]);
    await saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, coverAlt: "One", coverFile: await photo(20) });
    const first = (await row(q.id)).coverBlobKey!;
    await saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, coverAlt: "Two", coverFile: await photo(200) });
    const second = (await row(q.id)).coverBlobKey!;
    expect(second).not.toBe(first);
    expect(await store().head(first)).toBeNull();

    // Alt text alone can change.
    expect((await saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, coverAlt: "Two, better" })).changed).toEqual(["cover"]);
    expect((await row(q.id)).coverBlobKey).toBe(second);

    await saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, removeCover: true });
    expect(await row(q.id)).toMatchObject({ coverBlobKey: null, coverAlt: null });
    expect(await store().head(second)).toBeNull();
  });

  it("prices QCTO programmes with an amount and a note, never Free (design.md §14, 2026-12-13)", async () => {
    const q = await course("accredited");
    const { user, ctx, actor } = await person(["sdp_admin"]);
    const save = (price: { rand: string; note?: string }) =>
      saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, price: { paid: true, ...price } });

    expect((await save({ rand: "18 000", note: "  Bursaries and   SETA funding available " })).changed).toEqual(["price"]);
    expect(await row(q.id)).toMatchObject({ priceCents: 1_800_000, priceNote: "Bursaries and SETA funding available" });
    expect((await row(q.id)).priceEditedAt).toBeTruthy();
    // The same values again: nothing changed. Note alone can change.
    expect((await save({ rand: "18000", note: "Bursaries and SETA funding available" })).changed).toEqual([]);
    expect((await save({ rand: "18000" })).changed).toEqual(["price"]);
    expect(await row(q.id)).toMatchObject({ priceCents: 1_800_000, priceNote: null });
    // Blank = no price shown (not "Free").
    await save({ rand: "" });
    expect(await row(q.id)).toMatchObject({ priceCents: null, priceNote: null });

    await expect(save({ rand: "", note: "Ask about funding" })).rejects.toThrow(/price the note goes with/);
    await expect(save({ rand: "lots" })).rejects.toThrow(/price in rand/);
    await expect(save({ rand: "18000", note: "x".repeat(161) })).rejects.toThrow(/160 characters/);

    // Audits say whether there is a note, never its text.
    const audits = await t.db.select().from(auditLog).where(eq(auditLog.actorId, user.id));
    expect(JSON.stringify(audits.map((a) => a.after))).not.toContain("Bursaries");
    expect(audits.map((a) => (a.after as { hasPriceNote?: boolean }).hasPriceNote)).toEqual([true, false, false]);
  });

  it("ignores a price note on short courses and reports nothing when nothing changed", async () => {
    const q = await course("short_course");
    const { ctx, actor } = await person(["sdp_admin"]);
    const r = await saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, price: { paid: false, rand: "", note: "Varies" } });
    expect(r.changed).toEqual([]);
    expect(await row(q.id)).toMatchObject({ priceCents: null, priceNote: null });
  });

  it("turns the coding partner on and off, marks it edited and audits the setting only (2026-12-11)", async () => {
    const q = await course("accredited");
    const { user, ctx, actor } = await person(["sdp_admin"]);
    expect((await row(q.id)).codingPartner).toBe(false);
    const on = await saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, codingPartner: true });
    expect(on.changed).toEqual(["codingPartner"]);
    expect(await row(q.id)).toMatchObject({ codingPartner: true, overviewEditedAt: null });
    expect((await row(q.id)).codingPartnerEditedAt).toBeTruthy();

    // Left out (an older form) = unchanged.
    expect((await saveCoursePage(ctx, actor, { ...base, qualificationId: q.id })).changed).toEqual([]);
    expect((await saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, codingPartner: false })).changed).toEqual(["codingPartner"]);
    expect((await row(q.id)).codingPartner).toBe(false);

    const audits = await t.db.select().from(auditLog).where(eq(auditLog.actorId, user.id));
    expect(audits.map((a) => (a.after as { codingPartner?: boolean }).codingPartner)).toEqual([true, false]);
  });

  it("leaves the course page's fields alone when the Fundisa panel saves on its own (design.md §14, 2026-12-17)", async () => {
    const q = await course("short_course");
    const { ctx, actor } = await person(["sdp_admin"]);
    await saveCoursePage(ctx, actor, {
      ...base,
      qualificationId: q.id,
      overview: "## Who it's for\n\nAnyone.",
      subtitle: "One line",
      coverAlt: "A microphone",
      coverFile: await photo(40),
      price: { paid: true, rand: "450" },
    });
    const before = await row(q.id);

    // What the Fundisa panel posts: no overview, subtitle, alt text or price.
    const r = await saveCoursePage(ctx, actor, {
      qualificationId: q.id,
      coverFile: null,
      removeCover: false,
      welcomeScript: "",
      codingPartner: !before.codingPartner,
    });
    expect(r.changed).toEqual(["codingPartner"]);
    const after = await row(q.id);
    expect(after).toMatchObject({
      overview: before.overview,
      subtitle: before.subtitle,
      coverBlobKey: before.coverBlobKey,
      coverAlt: before.coverAlt,
      priceCents: before.priceCents,
      overviewEditedAt: before.overviewEditedAt,
      coverEditedAt: before.coverEditedAt,
    });
  });

  it("refuses bad input with a plain message and saves nothing", async () => {
    const q = await course("short_course");
    const { ctx, actor } = await person(["sdp_admin"]);
    const save = (extra: Partial<Parameters<typeof saveCoursePage>[2]>) =>
      saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, ...extra });
    await expect(save({ overview: "![](https://example.com/a.png)" })).rejects.toThrow(/Overview line 1/);
    await expect(save({ coverFile: await photo(30), coverAlt: "  " })).rejects.toThrow(/alt text/);
    await expect(save({ coverFile: new TextEncoder().encode("nope"), coverAlt: "x" })).rejects.toThrow(CoursePageError);
    await expect(save({ price: { paid: true, rand: "lots" } })).rejects.toThrow(/price in rand/);
    await expect(save({ price: { paid: true, rand: "0" } })).rejects.toThrow(/price in rand/);
    expect(await row(q.id)).toMatchObject({ overview: null, priceCents: null, coverBlobKey: null, overviewEditedAt: null });
  });
});

describe("coverForRequest (/learn/courses/:id/cover)", () => {
  it("serves published covers to everyone and draft covers only to publishers", async () => {
    const { ctx, actor } = await person(["sdp_admin"]);
    const listed = await course("short_course", "active");
    const draft = await course("short_course", "draft");
    for (const q of [listed, draft]) {
      await saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, coverAlt: "A desk", coverFile: await photo(40) });
    }
    expect(await coverForRequest(ctx, listed.id, false)).toMatchObject({ listed: true });
    expect(await coverForRequest(ctx, draft.id, false)).toBeNull();
    expect(await coverForRequest(ctx, draft.id, true)).toMatchObject({ listed: false });
    expect(await coverForRequest(ctx, (await course("short_course")).id, true)).toBeNull();
  });
});

describe("re-imports and LMS edits", () => {
  const enc = new TextEncoder();
  async function zip(course: string, overview: string, extra: Record<string, Uint8Array> = {}) {
    const entries: Record<string, Uint8Array> = {};
    for (const [k, v] of Object.entries({ ...SHORT_EXAMPLE_PACKAGE, "course.yaml": course, "overview.md": overview })) {
      entries[`${SHORT_EXAMPLE_FOLDER}/${k}`] = enc.encode(v);
    }
    for (const [k, v] of Object.entries(extra)) entries[`${SHORT_EXAMPLE_FOLDER}/${k}`] = v;
    return zipSync(entries);
  }
  const yaml = (extra: string) => `${SHORT_EXAMPLE_PACKAGE["course.yaml"]!.trimEnd()}\n${extra}\n`;

  it("imports the fields, then keeps the ones an admin changed in the LMS", async () => {
    const { ctx, actor } = await person(["sdp_admin"]);
    const cover = await photo(60);
    const first = await runPackageImport(
      ctx,
      actor,
      await zip(yaml('price_rand: 450\ncover_image: cover.png\ncover_alt: "A shop counter"'), "## Version one\n", { "cover.png": cover }),
      "import",
      () => undefined,
    );
    expect(first.stage).toBe("done");
    const id = first.stage === "done" ? first.qualificationId : "";
    const imported = await row(id);
    expect(imported).toMatchObject({ overview: "## Version one", priceCents: 45000, coverAlt: "A shop counter" });
    expect(await store().head(imported.coverBlobKey!)).not.toBeNull();

    // The admin rewrites the overview in the LMS.
    await saveCoursePage(ctx, actor, { ...base, qualificationId: id, overview: "## Admin version", coverAlt: "A shop counter" });

    const check = await runPackageImport(
      ctx,
      actor,
      await zip(yaml('price_rand: 300\ncover_image: cover.png\ncover_alt: "A shop counter"'), "## Version two\n", { "cover.png": cover }),
      "check",
      () => undefined,
    );
    expect(check.stage === "checked" && check.findings.map((f) => f.message)).toContain(
      "Overview: kept, changed in the LMS. Update the package to match the LMS.",
    );
    expect((await row(id)).priceCents).toBe(45000); // a check changes nothing

    await runPackageImport(
      ctx,
      actor,
      await zip(yaml('price_rand: 300\ncover_image: cover.png\ncover_alt: "A shop counter"'), "## Version two\n", { "cover.png": cover }),
      "import",
      () => undefined,
    );
    // Overview kept (edited in the LMS); price updated (never edited); same cover.
    expect(await row(id)).toMatchObject({ overview: "## Admin version", priceCents: 30000, coverBlobKey: imported.coverBlobKey });
  });

  it("imports coding_partner, then keeps an admin's change to it (2026-12-11)", async () => {
    const { ctx, actor } = await person(["sdp_admin"]);
    const pkg = async (on: boolean) =>
      zip(yaml(`coding_partner: ${on}`).replace("SC-customer-service-basics", "SC-coding-partner"), "## Hi\n");
    const first = await runPackageImport(ctx, actor, await pkg(true), "import", () => undefined);
    expect(first.stage).toBe("done");
    const id = first.stage === "done" ? first.qualificationId : "";
    expect(await row(id)).toMatchObject({ codingPartner: true, codingPartnerEditedAt: null });

    // The admin turns it off in the LMS; a re-import asking for "on" keeps "off".
    await saveCoursePage(ctx, actor, { ...base, qualificationId: id, overview: "## Hi", codingPartner: false });
    const again = await runPackageImport(ctx, actor, await pkg(true), "import", () => undefined);
    expect(again.stage === "done" && again.findings.map((f) => f.message)).toContain(
      "Coding partner: kept, changed in the LMS. Update the package to match the LMS.",
    );
    expect((await row(id)).codingPartner).toBe(false);
  });

  it("reports a broken cover image on the check, before anything is written", async () => {
    const { ctx, actor } = await person(["sdp_admin"]);
    const state = await runPackageImport(
      ctx,
      actor,
      await zip(yaml('cover_image: cover.png\ncover_alt: "x"').replace("SC-customer-service-basics", "SC-broken-cover"), "## Hi\n", {
        "cover.png": enc.encode("not really a png"),
      }),
      "check",
      () => undefined,
    );
    expect(state).toMatchObject({ stage: "checked", counts: null });
    expect(state.stage === "checked" && state.findings.filter((f) => f.code === "cover").map((f) => f.level)).toEqual(["error"]);
  });
});
