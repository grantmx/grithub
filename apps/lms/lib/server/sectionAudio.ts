import { createHash } from "node:crypto";
import { and, eq, inArray, lt, or } from "drizzle-orm";
import { contentItems, sectionAudio, sectionMediaScripts } from "db";
import {
  AUDIO_LANGUAGES,
  type AudioLanguage,
  isAudioLanguage,
} from "@/lib/audioLanguages";
import type { AccessContext, Requirement } from "@/lib/access";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { type SpeechEngine, SpeechError } from "./elevenlabs";
import type { EvidenceStore } from "./evidenceStore";

/**
 * Section narration (design decisions 2026-12-03, docs/lms/design.md): each
 * section's audio script (from the content package's `audio_script`) is read
 * aloud by ElevenLabs once the section text is approved, stored privately in
 * Vercel Blob, and played on the learning page behind an enrolment check.
 *
 * Flow: moderator approval publishes the section text and calls
 * queueSectionAudio(); generatePendingSectionAudio() (daily cron and the
 * `content:audio` CLI) makes the MP3s. A script, voice or model change gives a
 * new hash, so only changed sections are regenerated (and paid for).
 */

/** Narration settings: one place to change the voice or model. */
export const NARRATION = {
  voiceId: "zzAIcrq5pp7webLI6ptl",
  modelId: "eleven_v4",
  // Speech is clear at 64 kbps and costs learners half the mobile data of 128.
  outputFormat: "mp3_44100_64",
  bitrateKbps: 64,
} as const;

/** Longest script sent in one request (package scripts are ~1,300 characters). */
export const MAX_SCRIPT_CHARS = 5000;
/** Failed generations are retried this many times in total, then left for a person. */
export const MAX_ATTEMPTS = 3;

const BLOB_PREFIX = "section-audio";

type Db = Pick<ServerCtx, "db">;
type Settings = { voiceId: string; modelId: string; outputFormat: string };

/** What a stored MP3 was made from: the script and every setting that changes the sound. */
export function narrationHash(
  script: string,
  language: AudioLanguage,
  settings: Settings = NARRATION,
): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        script,
        language,
        settings.voiceId,
        settings.modelId,
        settings.outputFormat,
      ]),
    )
    .digest("hex");
}

/** Duration of a constant-bitrate MP3 from its size. */
export function estimateDurationSeconds(
  bytes: number,
  kbps: number = NARRATION.bitrateKbps,
): number {
  return Math.max(1, Math.round((bytes * 8) / (kbps * 1000)));
}

export function audioPathname(
  sectionId: string,
  language: AudioLanguage,
  hash: string,
): string {
  return `${BLOB_PREFIX}/${sectionId}/${language}/${hash.slice(0, 32)}.mp3`;
}

async function audioScripts(ctx: Db, sectionId: string) {
  const rows = await ctx.db
    .select({
      language: sectionMediaScripts.language,
      script: sectionMediaScripts.script,
      tenantId: sectionMediaScripts.tenantId,
    })
    .from(sectionMediaScripts)
    .where(
      and(
        eq(sectionMediaScripts.sectionId, sectionId),
        eq(sectionMediaScripts.kind, "audio"),
      ),
    );
  return rows.filter(
    (r): r is typeof r & { language: AudioLanguage } =>
      isAudioLanguage(r.language) && r.script.trim().length > 0,
  );
}

/** True when the section has published text, i.e. it has been approved. */
async function sectionIsPublished(
  ctx: Db,
  sectionId: string,
): Promise<boolean> {
  const [row] = await ctx.db
    .select({ id: contentItems.id })
    .from(contentItems)
    .where(
      and(
        eq(contentItems.sectionId, sectionId),
        eq(contentItems.kind, "text"),
        eq(contentItems.status, "published"),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export type QueueResult = {
  queued: AudioLanguage[];
  unchanged: AudioLanguage[];
  removed: AudioLanguage[];
};

/**
 * Mark a section's narration as needing (re)generation for every language
 * that has a script and whose stored audio is out of date. Cheap: database
 * only, so it can run straight after an approval. Sections whose text is not
 * published are left alone.
 */
export async function queueSectionAudio(
  ctx: Db,
  sectionId: string,
  store?: EvidenceStore,
): Promise<QueueResult> {
  const out: QueueResult = { queued: [], unchanged: [], removed: [] };
  if (!(await sectionIsPublished(ctx, sectionId))) return out;
  const scripts = await audioScripts(ctx, sectionId);
  const existing = await ctx.db
    .select()
    .from(sectionAudio)
    .where(eq(sectionAudio.sectionId, sectionId));

  for (const s of scripts) {
    const hash = narrationHash(s.script, s.language);
    const row = existing.find((r) => r.language === s.language);
    if (!row) {
      await ctx.db.insert(sectionAudio).values({
        sectionId,
        language: s.language,
        scriptHash: hash,
        status: "pending",
        tenantId: s.tenantId,
      });
      out.queued.push(s.language);
    } else if (row.scriptHash === hash && row.status !== "failed") {
      out.unchanged.push(s.language);
    } else {
      await ctx.db
        .update(sectionAudio)
        .set({
          scriptHash: hash,
          status: "pending",
          attempts: 0,
          lastError: null,
        })
        .where(eq(sectionAudio.id, row.id));
      out.queued.push(s.language);
    }
  }

  // A script that was removed from the package: its narration goes too.
  for (const row of existing) {
    if (scripts.some((s) => s.language === row.language)) continue;
    await ctx.db.delete(sectionAudio).where(eq(sectionAudio.id, row.id));
    if (row.blobPathname && store)
      await store.remove(row.blobPathname).catch(() => {});
    if (isAudioLanguage(row.language)) out.removed.push(row.language);
  }
  return out;
}

/** Queue every published section of the given sections (or all with an audio script). */
export async function queueAllSectionAudio(
  ctx: Db,
  store?: EvidenceStore,
  sectionIds?: string[],
): Promise<{ sections: number; queued: number }> {
  const ids = sectionIds ?? [
    ...new Set(
      (
        await ctx.db
          .select({ sectionId: sectionMediaScripts.sectionId })
          .from(sectionMediaScripts)
          .where(eq(sectionMediaScripts.kind, "audio"))
      ).map((r) => r.sectionId),
    ),
  ];
  let queued = 0;
  for (const id of ids)
    queued += (await queueSectionAudio(ctx, id, store)).queued.length;
  return { sections: ids.length, queued };
}

export type GenerateResult = {
  generated: number;
  failed: number;
  skipped: number;
  characters: number;
  /** Set when the run stopped early because a file couldn't be saved. */
  stopped?: "storage";
};

/**
 * The private Blob store refused access before any ElevenLabs request was
 * made (a wrong or revoked BLOB_READ_WRITE_TOKEN): nothing was claimed or spent.
 */
export class StorageUnavailableError extends Error {
  constructor(cause: unknown) {
    super(
      `The audio store can't be reached (${cause instanceof Error ? cause.message : "unknown error"}).`,
    );
    this.name = "StorageUnavailableError";
  }
}

/**
 * Make the MP3s for queued narration (oldest first, at most `limit`). Each
 * one is one ElevenLabs request; failures are recorded with a short code and
 * retried on later runs up to MAX_ATTEMPTS. The store is checked before the
 * first request (StorageUnavailableError), and a failed save stops the run, so
 * a storage problem never pays for audio that can't be kept.
 */
export async function generatePendingSectionAudio(
  ctx: Pick<ServerCtx, "db" | "ipHash">,
  deps: {
    engine: SpeechEngine;
    store: EvidenceStore;
    limit?: number;
    /** Who started the run (CLI); null for the cron job. */
    actorId?: string | null;
  },
): Promise<GenerateResult> {
  const result: GenerateResult = {
    generated: 0,
    failed: 0,
    skipped: 0,
    characters: 0,
  };
  const rows = await ctx.db
    .select()
    .from(sectionAudio)
    .where(
      or(
        eq(sectionAudio.status, "pending"),
        and(
          eq(sectionAudio.status, "failed"),
          lt(sectionAudio.attempts, MAX_ATTEMPTS),
        ),
      ),
    )
    .orderBy(sectionAudio.updatedAt)
    .limit(deps.limit ?? 20);

  if (rows.length > 0) {
    try {
      await deps.store.check();
    } catch (e) {
      throw new StorageUnavailableError(e);
    }
  }

  for (const row of rows) {
    if (
      !isAudioLanguage(row.language) ||
      !(await sectionIsPublished(ctx, row.sectionId))
    ) {
      result.skipped += 1;
      continue;
    }
    const language = row.language;
    const script = (await audioScripts(ctx, row.sectionId)).find(
      (s) => s.language === language,
    )?.script;
    if (!script) {
      result.skipped += 1;
      continue;
    }
    const hash = narrationHash(script, language);

    // Claim the row (another run may be working on it).
    const claimed = await ctx.db
      .update(sectionAudio)
      .set({ scriptHash: hash, attempts: row.attempts + 1 })
      .where(
        and(
          eq(sectionAudio.id, row.id),
          eq(sectionAudio.attempts, row.attempts),
          inArray(sectionAudio.status, ["pending", "failed"]),
        ),
      )
      .returning({ id: sectionAudio.id });
    if (claimed.length === 0) {
      result.skipped += 1;
      continue;
    }

    try {
      if (script.length > MAX_SCRIPT_CHARS) throw new SpeechError("too_long");
      const pathname = audioPathname(row.sectionId, language, hash);
      let size = (await deps.store.head(pathname))?.size ?? 0;
      if (!size) {
        const bytes = await deps.engine.synthesize({
          text: script,
          voiceId: NARRATION.voiceId,
          modelId: NARRATION.modelId,
          languageCode: AUDIO_LANGUAGES[language].elevenLabsCode,
          outputFormat: NARRATION.outputFormat,
        });
        if (bytes.byteLength === 0) throw new SpeechError("empty");
        result.characters += script.length;
        try {
          size = (await deps.store.put(pathname, bytes, "audio/mpeg")).size;
        } catch {
          throw new SaveError();
        }
      }
      await ctx.db
        .update(sectionAudio)
        .set({
          status: "ready",
          readyHash: hash,
          blobPathname: pathname,
          sizeBytes: size,
          durationSeconds: estimateDurationSeconds(size),
          characters: script.length,
          voiceId: NARRATION.voiceId,
          modelId: NARRATION.modelId,
          lastError: null,
          generatedAt: new Date(),
        })
        .where(eq(sectionAudio.id, row.id));
      if (row.blobPathname && row.blobPathname !== pathname) {
        await deps.store.remove(row.blobPathname).catch(() => {});
      }
      await writeAudit(ctx, {
        action: "content.audio.generated",
        actorId: deps.actorId ?? null,
        entityType: "section",
        entityId: row.sectionId,
        after: { language, characters: script.length, bytes: size },
      });
      result.generated += 1;
    } catch (e) {
      const code =
        e instanceof SpeechError
          ? e.code
          : e instanceof SaveError
            ? "storage_write"
            : "error";
      await ctx.db
        .update(sectionAudio)
        .set({ status: "failed", lastError: code })
        .where(eq(sectionAudio.id, row.id));
      await writeAudit(ctx, {
        action: "content.audio.failed",
        actorId: deps.actorId ?? null,
        entityType: "section",
        entityId: row.sectionId,
        after: { language, code, attempt: row.attempts + 1 },
      });
      result.failed += 1;
      // The rest would be paid for and lost the same way: stop here.
      if (e instanceof SaveError) {
        result.stopped = "storage";
        break;
      }
    }
  }
  return result;
}

/** The MP3 was made (and paid for) but couldn't be saved. */
class SaveError extends Error {}

export type SectionNarration = {
  id: string;
  language: AudioLanguage;
  durationSeconds: number;
  sizeBytes: number;
  /** The audio script, shown as the transcript (it is exactly what is spoken). */
  transcript: string;
};

/**
 * The narration a learner can play for a section, or null. Only audio whose
 * stored file was made from the current script is offered, so the transcript
 * always matches what is heard.
 */
export async function narrationForSection(
  ctx: Db,
  sectionId: string,
  language: AudioLanguage,
): Promise<SectionNarration | null> {
  const [row] = await ctx.db
    .select()
    .from(sectionAudio)
    .where(
      and(
        eq(sectionAudio.sectionId, sectionId),
        eq(sectionAudio.language, language),
        eq(sectionAudio.status, "ready"),
      ),
    );
  if (!row?.readyHash || !row.sizeBytes || !row.blobPathname) return null;
  const script = (await audioScripts(ctx, sectionId)).find(
    (s) => s.language === language,
  )?.script;
  if (!script || narrationHash(script, language) !== row.readyHash) return null;
  return {
    id: row.id,
    language,
    durationSeconds:
      row.durationSeconds ?? estimateDurationSeconds(row.sizeBytes),
    sizeBytes: row.sizeBytes,
    transcript: script,
  };
}

export type NarrationStatus = {
  sectionsWithScript: number;
  publishedWithScript: number;
  ready: number;
  pending: number;
  failed: number;
  /** Published sections whose current script has no matching audio yet. */
  toGenerate: number;
  /** Characters those would use (roughly the ElevenLabs credits). */
  charactersToGenerate: number;
};

/** Counts for the CLI report (ids and counts only, never script text). */
export async function narrationStatus(ctx: Db): Promise<NarrationStatus> {
  const scripts = await ctx.db
    .select({
      sectionId: sectionMediaScripts.sectionId,
      language: sectionMediaScripts.language,
      script: sectionMediaScripts.script,
    })
    .from(sectionMediaScripts)
    .where(eq(sectionMediaScripts.kind, "audio"));
  const rows = await ctx.db.select().from(sectionAudio);
  const out: NarrationStatus = {
    sectionsWithScript: new Set(scripts.map((s) => s.sectionId)).size,
    publishedWithScript: 0,
    ready: rows.filter((r) => r.status === "ready").length,
    pending: rows.filter((r) => r.status === "pending").length,
    failed: rows.filter((r) => r.status === "failed").length,
    toGenerate: 0,
    charactersToGenerate: 0,
  };
  const published = new Set<string>();
  for (const s of scripts) {
    if (!isAudioLanguage(s.language)) continue;
    if (
      !published.has(s.sectionId) &&
      !(await sectionIsPublished(ctx, s.sectionId))
    )
      continue;
    published.add(s.sectionId);
    const row = rows.find(
      (r) => r.sectionId === s.sectionId && r.language === s.language,
    );
    if (
      row?.status === "ready" &&
      row.readyHash === narrationHash(s.script, s.language)
    )
      continue;
    out.toGenerate += 1;
    out.charactersToGenerate += s.script.length;
  }
  out.publishedWithScript = published.size;
  return out;
}

/** Who may start a narration run by hand (it spends ElevenLabs credits). */
const NARRATION_RUNNER: Requirement = {
  kind: "roles",
  anyOf: ["sdp_admin"],
  stepUp: true,
};

/**
 * CLI run (`content:audio`): an SDP admin queues every published section whose
 * narration is missing or out of date, then generates up to `limit` of them.
 */
export async function runNarration(
  ctx: Pick<ServerCtx, "db" | "ipHash">,
  actor: AccessContext | null,
  deps: { engine: SpeechEngine; store: EvidenceStore; limit: number },
): Promise<{ queued: number } & GenerateResult> {
  const a = await authorize(ctx, actor, NARRATION_RUNNER, "content.audio.run");
  const { queued } = await queueAllSectionAudio(ctx, deps.store);
  const generated = await generatePendingSectionAudio(ctx, {
    ...deps,
    actorId: a.userId,
  });
  return { queued, ...generated };
}
