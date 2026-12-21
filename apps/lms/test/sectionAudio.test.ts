import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  auditLog,
  contentItems,
  modules,
  sectionAudio,
  sectionMediaScripts,
  sections,
  users,
} from "db";
import { seedDemo } from "db/seed";
import { FundisaOrb } from "@/components/learn/FundisaOrb";
import { SectionBody } from "@/components/learn/SectionBody";
import { spokenDuration } from "@/lib/fundisa";
import { AccessDeniedError } from "@/lib/server/auth";
import { recordReview } from "@/lib/server/contentApproval";
import {
  type SpeechEngine,
  type SpeechRequest,
  SpeechError,
} from "@/lib/server/elevenlabs";
import { evidenceStore } from "@/lib/server/evidenceStore";
import {
  LearningError,
  getNarrationForLearner,
  getSectionPage,
} from "@/lib/server/learning";
import {
  MAX_ATTEMPTS,
  NARRATION,
  audioPathname,
  estimateDurationSeconds,
  generatePendingSectionAudio,
  narrationHash,
  narrationStatus,
  queueSectionAudio,
  StorageUnavailableError,
  runNarration,
} from "@/lib/server/sectionAudio";
import {
  actorFor,
  createTestDb,
  makeCtx,
  makeUser,
  type TestDb,
} from "./helpers";

// Fake scripts and a fake speech engine: no ElevenLabs requests in tests.
const SCRIPT_V1 = "Fake narration script for a test section. Version one.";
const SCRIPT_V2 =
  "Fake narration script for a test section. Version two, revised.";

const store = evidenceStore({ ...process.env, EVIDENCE_STORE: "memory" });

class FakeEngine implements SpeechEngine {
  calls: SpeechRequest[] = [];
  failWith: string | null = null;
  async synthesize(req: SpeechRequest): Promise<Uint8Array> {
    this.calls.push(req);
    if (this.failWith) throw new SpeechError(this.failWith);
    return new Uint8Array(16_000).fill(1); // 2 s at 64 kbps
  }
}

let t: TestDb;
let sectionId: string;

beforeAll(async () => {
  t = await createTestDb();
  const { qualificationId } = await seedDemo(t.db);
  const [s] = await t.db
    .select({ id: sections.id })
    .from(sections)
    .innerJoin(modules, eq(modules.id, sections.moduleId))
    .where(
      and(
        eq(modules.qualificationId, qualificationId),
        eq(modules.type, "knowledge"),
      ),
    )
    .orderBy(modules.sortOrder, sections.sortOrder)
    .limit(1);
  sectionId = s!.id;
});
afterAll(async () => {
  await t?.teardown();
});

async function learner() {
  const [u] = await t.db
    .select()
    .from(users)
    .where(eq(users.email, "demo.learner1@example.invalid"));
  const ctx = makeCtx(t.db);
  return { ctx, actor: (await actorFor(ctx, u!.id)).actor };
}

async function staff(
  role: "assessor" | "moderator" | "sdp_admin" | "facilitator",
) {
  const u = await makeUser(t.db, { roles: [role], passkeys: 1 });
  return (await actorFor(makeCtx(t.db), u.id)).actor;
}

async function setScript(script: string | null) {
  await t.db
    .delete(sectionMediaScripts)
    .where(eq(sectionMediaScripts.sectionId, sectionId));
  if (script)
    await t.db
      .insert(sectionMediaScripts)
      .values({ sectionId, kind: "audio", script });
}

/** A new draft version of the section text, approved by an assessor and then a moderator. */
async function approveNewTextVersion() {
  const ctx = makeCtx(t.db);
  const [latest] = await t.db
    .select()
    .from(contentItems)
    .where(
      and(
        eq(contentItems.sectionId, sectionId),
        eq(contentItems.kind, "text"),
        eq(contentItems.status, "published"),
      ),
    );
  const [draft] = await t.db
    .insert(contentItems)
    .values({
      sectionId,
      kind: "text",
      title: latest!.title,
      body: `${latest!.body}\n\nFake revision ${Date.now()}.`,
      sortOrder: latest!.sortOrder,
      status: "draft",
      version: latest!.version + 1,
    })
    .returning();
  await recordReview(ctx, await staff("assessor"), {
    type: "content_item",
    targetId: draft!.id,
    stage: "assessor",
    outcome: "approved",
  });
  await recordReview(ctx, await staff("moderator"), {
    type: "content_item",
    targetId: draft!.id,
    stage: "moderator",
    outcome: "approved",
  });
}

const row = async () =>
  (
    await t.db
      .select()
      .from(sectionAudio)
      .where(eq(sectionAudio.sectionId, sectionId))
  )[0];

describe("narration helpers", () => {
  it("hashes the script together with the voice, model and format", () => {
    const a = narrationHash(SCRIPT_V1, "en");
    expect(narrationHash(SCRIPT_V1, "en")).toBe(a);
    expect(narrationHash(SCRIPT_V2, "en")).not.toBe(a);
    expect(
      narrationHash(SCRIPT_V1, "en", { ...NARRATION, voiceId: "other-voice" }),
    ).not.toBe(a);
  });

  it("estimates duration from a 64 kbps MP3's size", () => {
    expect(estimateDurationSeconds(16_000)).toBe(2);
    expect(estimateDurationSeconds(10)).toBe(1);
  });

  it("stores files under a per-section, per-language path", () => {
    expect(audioPathname("sec-1", "en", "a".repeat(64))).toBe(
      `section-audio/sec-1/en/${"a".repeat(32)}.mp3`,
    );
  });
});

describe("section narration", () => {
  beforeEach(async () => {
    await t.db.delete(sectionAudio);
    await setScript(SCRIPT_V1);
  });

  it("is queued when a moderator approves the section text, and generated once", async () => {
    await approveNewTextVersion();
    expect(await row()).toMatchObject({
      status: "pending",
      language: "en",
      attempts: 0,
    });

    const engine = new FakeEngine();
    const r = await generatePendingSectionAudio(makeCtx(t.db), {
      engine,
      store,
    });
    expect(r).toMatchObject({
      generated: 1,
      failed: 0,
      characters: SCRIPT_V1.length,
    });
    expect(engine.calls).toEqual([
      {
        text: SCRIPT_V1,
        voiceId: "zzAIcrq5pp7webLI6ptl",
        modelId: "eleven_v4",
        languageCode: "en",
        outputFormat: "mp3_44100_64",
      },
    ]);
    const ready = await row();
    expect(ready).toMatchObject({
      status: "ready",
      sizeBytes: 16_000,
      durationSeconds: 2,
      characters: SCRIPT_V1.length,
    });
    expect(await store.head(ready!.blobPathname!)).toMatchObject({
      size: 16_000,
      contentType: "audio/mpeg",
    });

    // Nothing left to do: no further requests.
    expect(
      (await generatePendingSectionAudio(makeCtx(t.db), { engine, store }))
        .generated,
    ).toBe(0);
    expect(
      (await queueSectionAudio(makeCtx(t.db), sectionId)).unchanged,
    ).toEqual(["en"]);
    expect(engine.calls).toHaveLength(1);

    // Audit holds ids and counts only, never the script.
    const [audit] = await t.db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, "content.audio.generated"),
          eq(auditLog.entityId, sectionId),
        ),
      );
    expect(audit!.after).toEqual({
      language: "en",
      characters: SCRIPT_V1.length,
      bytes: 16_000,
    });
    expect(JSON.stringify(audit)).not.toContain("Fake narration");
  });

  it("is not made for sections that aren't published", async () => {
    const [base] = await t.db
      .select()
      .from(sections)
      .where(eq(sections.id, sectionId));
    const [draftSection] = await t.db
      .insert(sections)
      .values({
        moduleId: base!.moduleId,
        title: "Fake draft section",
        curriculumComponentRef: base!.curriculumComponentRef,
        sortOrder: 99,
      })
      .returning();
    await t.db.insert(contentItems).values({
      sectionId: draftSection!.id,
      kind: "text",
      title: "Fake",
      body: "Fake draft text.",
      sortOrder: 1,
      status: "draft",
    });
    await t.db.insert(sectionMediaScripts).values({
      sectionId: draftSection!.id,
      kind: "audio",
      script: SCRIPT_V1,
    });
    expect(await queueSectionAudio(makeCtx(t.db), draftSection!.id)).toEqual({
      queued: [],
      unchanged: [],
      removed: [],
    });
    expect(
      await t.db
        .select()
        .from(sectionAudio)
        .where(eq(sectionAudio.sectionId, draftSection!.id)),
    ).toEqual([]);
  });

  it("shows learners the narration and its transcript, and plays only for enrolled learners", async () => {
    await queueSectionAudio(makeCtx(t.db), sectionId);
    await generatePendingSectionAudio(makeCtx(t.db), {
      engine: new FakeEngine(),
      store,
    });
    const { ctx, actor } = await learner();
    const page = await getSectionPage(ctx, actor, sectionId);
    expect(page.narration).toMatchObject({
      language: "en",
      durationSeconds: 2,
      sizeBytes: 16_000,
      transcript: SCRIPT_V1,
    });

    const file = await getNarrationForLearner(ctx, actor, page.narration!.id);
    expect(file.pathname).toMatch(/^section-audio\//);

    const outsider = await makeUser(t.db);
    const { actor: other } = await actorFor(ctx, outsider.id);
    await expect(
      getNarrationForLearner(ctx, other, page.narration!.id),
    ).rejects.toBeInstanceOf(LearningError);

    // The orb (design.md §14, 2026-12-10) offers Listen and a Transcript
    // button, but no link to the file; the lesson body no longer plays it.
    const html = renderToStaticMarkup(
      createElement(FundisaOrb, {
        source: { kind: "narration", narrationId: page.narration!.id },
        label: `Listen to this lesson, ${spokenDuration(page.narration!.durationSeconds)}`,
        transcript: page.narration!.transcript,
      }),
    );
    expect(html).toContain('aria-label="Listen to this lesson, 2 seconds"');
    expect(html).toContain("Transcript");
    expect(html).not.toContain("section-audio/");
    expect(html).not.toContain("<audio");
    const body = renderToStaticMarkup(
      createElement(SectionBody, { media: [], texts: [] }),
    );
    expect(body).not.toContain("Listen");
  });

  it("hides out-of-date narration after a script change and regenerates it", async () => {
    await queueSectionAudio(makeCtx(t.db), sectionId);
    const engine = new FakeEngine();
    await generatePendingSectionAudio(makeCtx(t.db), { engine, store });
    const oldPath = (await row())!.blobPathname!;

    await setScript(SCRIPT_V2);
    const { ctx, actor } = await learner();
    expect((await getSectionPage(ctx, actor, sectionId)).narration).toBeNull();

    expect((await queueSectionAudio(makeCtx(t.db), sectionId)).queued).toEqual([
      "en",
    ]);
    await generatePendingSectionAudio(makeCtx(t.db), { engine, store });
    const now = await row();
    expect(now!.status).toBe("ready");
    expect(now!.blobPathname).not.toBe(oldPath);
    expect(await store.head(oldPath)).toBeNull();
    expect(
      (await getSectionPage(ctx, actor, sectionId)).narration?.transcript,
    ).toBe(SCRIPT_V2);
  });

  it("records failures with a short code and stops retrying after the limit", async () => {
    await queueSectionAudio(makeCtx(t.db), sectionId);
    const engine = new FakeEngine();
    engine.failWith = "http_429";
    for (let i = 0; i < MAX_ATTEMPTS + 1; i++) {
      await generatePendingSectionAudio(makeCtx(t.db), { engine, store });
    }
    expect(engine.calls).toHaveLength(MAX_ATTEMPTS);
    expect(await row()).toMatchObject({
      status: "failed",
      lastError: "http_429",
      attempts: MAX_ATTEMPTS,
    });
    const { ctx, actor } = await learner();
    expect((await getSectionPage(ctx, actor, sectionId)).narration).toBeNull();

    // Queuing again (the CLI) gives it a fresh set of attempts.
    expect((await queueSectionAudio(makeCtx(t.db), sectionId)).queued).toEqual([
      "en",
    ]);
    engine.failWith = null;
    expect(
      (await generatePendingSectionAudio(makeCtx(t.db), { engine, store }))
        .generated,
    ).toBe(1);
  });

  it("makes no ElevenLabs request when the store refuses access", async () => {
    await queueSectionAudio(makeCtx(t.db), sectionId);
    const engine = new FakeEngine();
    const denied = {
      ...store,
      async check() {
        throw new Error("Access denied");
      },
    };
    await expect(
      generatePendingSectionAudio(makeCtx(t.db), { engine, store: denied }),
    ).rejects.toBeInstanceOf(StorageUnavailableError);
    expect(engine.calls).toHaveLength(0);
    // Nothing claimed: the row keeps its attempts for a run with a good token.
    expect(await row()).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("stops the run when a made MP3 can't be saved, and says why", async () => {
    await queueSectionAudio(makeCtx(t.db), sectionId);
    const engine = new FakeEngine();
    const cantSave = {
      ...store,
      async head() {
        return null; // not saved by an earlier test
      },
      async put(): Promise<never> {
        throw new Error("Access denied");
      },
    };
    const r = await generatePendingSectionAudio(makeCtx(t.db), {
      engine,
      store: cantSave,
    });
    expect(r).toMatchObject({ generated: 0, failed: 1, stopped: "storage" });
    expect(engine.calls).toHaveLength(1);
    expect(await row()).toMatchObject({
      status: "failed",
      lastError: "storage_write",
    });
  });

  it("removes narration when the script is removed from the package", async () => {
    await queueSectionAudio(makeCtx(t.db), sectionId, store);
    await generatePendingSectionAudio(makeCtx(t.db), {
      engine: new FakeEngine(),
      store,
    });
    const path = (await row())!.blobPathname!;
    await setScript(null);
    expect(
      (await queueSectionAudio(makeCtx(t.db), sectionId, store)).removed,
    ).toEqual(["en"]);
    expect(await row()).toBeUndefined();
    expect(await store.head(path)).toBeNull();
  });

  it("lets only an SDP admin start a run by hand, and reports counts", async () => {
    const engine = new FakeEngine();
    await expect(
      runNarration(makeCtx(t.db), await staff("facilitator"), {
        engine,
        store,
        limit: 5,
      }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    expect(
      (await narrationStatus(makeCtx(t.db))).toGenerate,
    ).toBeGreaterThanOrEqual(1);

    const r = await runNarration(makeCtx(t.db), await staff("sdp_admin"), {
      engine,
      store,
      limit: 5,
    });
    expect(r.generated).toBeGreaterThanOrEqual(1);
    expect((await narrationStatus(makeCtx(t.db))).toGenerate).toBe(0);
  });
});
