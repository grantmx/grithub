import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditLog, qualifications } from "db";
import { byteRange } from "@/lib/byteRange";
import { WELCOME_MAX, cleanWelcomeScript, courseWelcomePath, estimateSpokenSeconds, welcomeVersion } from "@/lib/courseWelcome";
import { saveCoursePage } from "@/lib/server/coursePage";
import { welcomeForCourse, welcomeForRequest } from "@/lib/server/courseWelcome";
import { type SpeechEngine, type SpeechRequest, SpeechError } from "@/lib/server/elevenlabs";
import { evidenceStore } from "@/lib/server/evidenceStore";
import { actorFor, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

// Fundisa's welcome per course (design.md §14, 2026-12-13). All content is made up.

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

/** A fake voice: 8,000 bytes (1 s at 64 kbps) per request; records what it was asked. */
function fakeEngine(fail = false) {
  const calls: SpeechRequest[] = [];
  const engine: SpeechEngine = {
    async synthesize(req) {
      calls.push(req);
      if (fail) throw new SpeechError("http_500");
      return new Uint8Array(8000).fill(calls.length);
    },
  };
  return { engine, calls };
}

async function admin() {
  const user = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
  const ctx = makeCtx(t.db);
  return { user, ctx, actor: (await actorFor(ctx, user.id)).actor };
}

let n = 0;
async function course(status: "draft" | "active" = "active") {
  n += 1;
  const [q] = await t.db
    .insert(qualifications)
    .values({ kind: "accredited", title: `Welcome programme ${n}`, curriculumCode: `WEL-${n}-${Date.now()}`, nqfLevel: 4, status })
    .returning();
  return q!;
}

const base = { overview: "", coverAlt: "", coverFile: null, removeCover: false };
const row = async (id: string) => (await t.db.select().from(qualifications).where(eq(qualifications.id, id)))[0]!;
const SCRIPT = "Welcome to this programme. I'm Fundisa, and I'll read every lesson with you.";

describe("saving Fundisa's welcome", () => {
  it("records the script on save, plays it on the course home with the script as transcript, and audits the length only", async () => {
    const q = await course();
    const { user, ctx, actor } = await admin();
    const { engine, calls } = fakeEngine();
    const r = await saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, welcomeScript: `  ${SCRIPT}\r\n` }, { store: store(), engine });
    expect(r.changed).toEqual(["welcome"]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ text: SCRIPT, languageCode: "en", outputFormat: "mp3_44100_64" });

    const saved = await row(q.id);
    expect(saved).toMatchObject({ welcomeScript: SCRIPT, welcomeAudioSeconds: 1 });
    expect(saved.welcomeAudioKey).toMatch(new RegExp(`^course-welcome/${q.id}/[0-9a-f]{32}\\.mp3$`));
    expect(await store().head(saved.welcomeAudioKey!)).toMatchObject({ size: 8000 });

    expect(await welcomeForCourse(ctx, q.id)).toEqual({
      src: courseWelcomePath(q.id, welcomeVersion(saved.welcomeAudioKey!)),
      durationSeconds: 1,
      transcript: SCRIPT,
    });

    const audits = await t.db.select().from(auditLog).where(eq(auditLog.actorId, user.id));
    expect(JSON.stringify(audits.map((a) => a.after))).not.toContain("Fundisa");
    expect((audits[0]!.after as { welcomeCharacters: number }).welcomeCharacters).toBe(SCRIPT.length);
  });

  it("never re-records an unchanged script; a new script replaces the old file; blank removes the welcome", async () => {
    const q = await course();
    const { ctx, actor } = await admin();
    const { engine, calls } = fakeEngine();
    const save = (welcomeScript: string | undefined) =>
      saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, welcomeScript }, { store: store(), engine });

    await save(SCRIPT);
    const first = (await row(q.id)).welcomeAudioKey!;
    expect((await save(SCRIPT)).changed).toEqual([]);
    expect((await save(undefined)).changed).toEqual([]); // an older form leaves it alone
    expect(calls).toHaveLength(1);

    expect((await save(`${SCRIPT} Let's begin.`)).changed).toEqual(["welcome"]);
    const second = (await row(q.id)).welcomeAudioKey!;
    expect(second).not.toBe(first);
    expect(await store().head(first)).toBeNull();

    expect((await save("   ")).changed).toEqual(["welcome"]);
    expect(await row(q.id)).toMatchObject({ welcomeScript: null, welcomeAudioKey: null, welcomeAudioSeconds: null });
    expect(await store().head(second)).toBeNull();
    expect(await welcomeForCourse(ctx, q.id)).toBeNull();
  });

  it("saves nothing when the script is too long, the voice fails or isn't set up", async () => {
    const q = await course();
    const { ctx, actor } = await admin();
    const save = (welcomeScript: string, engine: SpeechEngine | null) =>
      saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, overview: "## Changed", welcomeScript }, { store: store(), engine });
    await expect(save("x".repeat(WELCOME_MAX + 1), fakeEngine().engine)).rejects.toThrow(/1500 characters/);
    await expect(save(SCRIPT, fakeEngine(true).engine)).rejects.toThrow(/couldn't record/);
    await expect(save(SCRIPT, null)).rejects.toThrow(/isn't set up/);
    expect(await row(q.id)).toMatchObject({ overview: null, welcomeScript: null, welcomeAudioKey: null });
  });
});

describe("serving the welcome (/learn/courses/:id/welcome)", () => {
  it("published courses for everyone, drafts only for people who preview", async () => {
    const { ctx, actor } = await admin();
    const { engine } = fakeEngine();
    const live = await course("active");
    const draft = await course("draft");
    for (const q of [live, draft]) {
      await saveCoursePage(ctx, actor, { ...base, qualificationId: q.id, welcomeScript: SCRIPT }, { store: store(), engine });
    }
    expect(await welcomeForRequest(ctx, live.id, false)).toMatchObject({ listed: true });
    expect(await welcomeForRequest(ctx, draft.id, false)).toBeNull();
    expect(await welcomeForRequest(ctx, draft.id, true)).toMatchObject({ listed: false });
    expect(await welcomeForRequest(ctx, (await course()).id, true)).toBeNull();
  });

  it("honours byte ranges so ↺ 10 s works", () => {
    expect(byteRange(null, 100)).toBeNull();
    expect(byteRange("bytes=0-9", 100)).toEqual([0, 9]);
    expect(byteRange("bytes=90-", 100)).toEqual([90, 99]);
    expect(byteRange("bytes=-10", 100)).toEqual([90, 99]);
    expect(byteRange("bytes=50-500", 100)).toEqual([50, 99]);
    expect(byteRange("bytes=100-", 100)).toBe("unsatisfiable");
    expect(byteRange("bytes=0-1,5-9", 100)).toBeNull();
  });
});

describe("welcome helpers", () => {
  it("estimates the spoken length and cleans the script", () => {
    expect(estimateSpokenSeconds(0)).toBe(0);
    expect(estimateSpokenSeconds(1380)).toBe(92);
    expect(cleanWelcomeScript("  Hello\r\nthere \r ")).toBe("Hello\nthere");
  });
});
