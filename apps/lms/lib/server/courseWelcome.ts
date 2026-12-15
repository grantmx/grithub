import { eq } from "drizzle-orm";
import { qualifications } from "db";
import { courseWelcomePath, welcomeVersion } from "@/lib/courseWelcome";
import type { ServerCtx } from "./context";
import { type SpeechEngine, SpeechError } from "./elevenlabs";
import type { EvidenceStore } from "./evidenceStore";
import { NARRATION, estimateDurationSeconds, narrationHash } from "./sectionAudio";

/**
 * Fundisa's course welcome (design.md §14, 2026-12-13): recording on save,
 * and what the course home and /learn/courses/:id/welcome need. Recorded with the
 * lesson narration's voice and settings, so a voice change applies to both.
 */

const BLOB_PREFIX = "course-welcome";

export function welcomePathname(qualificationId: string, script: string): string {
  return `${BLOB_PREFIX}/${qualificationId}/${narrationHash(script, "en").slice(0, 32)}.mp3`;
}

/**
 * Record a script and store it privately. The same script (and voice) is
 * never paid for twice: an existing file at its hash is reused.
 */
export async function recordWelcome(
  deps: { engine: SpeechEngine | null; store: EvidenceStore },
  qualificationId: string,
  script: string,
): Promise<{ key: string; seconds: number }> {
  const key = welcomePathname(qualificationId, script);
  const existing = await deps.store.head(key);
  if (existing?.size) return { key, seconds: estimateDurationSeconds(existing.size) };
  if (!deps.engine) throw new SpeechError("not_configured");
  const bytes = await deps.engine.synthesize({
    text: script,
    voiceId: NARRATION.voiceId,
    modelId: NARRATION.modelId,
    languageCode: "en",
    outputFormat: NARRATION.outputFormat,
  });
  if (bytes.byteLength === 0) throw new SpeechError("empty");
  const stored = await deps.store.put(key, bytes, "audio/mpeg");
  return { key, seconds: estimateDurationSeconds(stored.size) };
}

export type CourseWelcome = {
  /** Same-origin URL of the recording (so the orb can follow the voice). */
  src: string;
  durationSeconds: number;
  /** The script: exactly what Fundisa says. */
  transcript: string;
};

/** The course home's welcome, or null when the course has none. */
export async function welcomeForCourse(ctx: Pick<ServerCtx, "db">, qualificationId: string): Promise<CourseWelcome | null> {
  const [row] = await ctx.db
    .select({
      script: qualifications.welcomeScript,
      key: qualifications.welcomeAudioKey,
      seconds: qualifications.welcomeAudioSeconds,
    })
    .from(qualifications)
    .where(eq(qualifications.id, qualificationId));
  return toWelcome(qualificationId, row);
}

export function toWelcome(
  qualificationId: string,
  row: { script: string | null; key: string | null; seconds: number | null } | undefined,
): CourseWelcome | null {
  if (!row?.script || !row.key) return null;
  return {
    src: courseWelcomePath(qualificationId, welcomeVersion(row.key)),
    durationSeconds: row.seconds ?? 0,
    transcript: row.script,
  };
}

/**
 * The stored welcome for /learn/courses/:id/welcome: published courses for everyone
 * (like the cover; it is the course's spoken introduction), drafts only for
 * people who may preview courses.
 */
export async function welcomeForRequest(
  ctx: Pick<ServerCtx, "db">,
  qualificationId: string,
  canSeeDrafts: boolean,
): Promise<{ key: string; listed: boolean } | null> {
  const [row] = await ctx.db
    .select({
      key: qualifications.welcomeAudioKey,
      status: qualifications.status,
      archivedAt: qualifications.archivedAt,
    })
    .from(qualifications)
    .where(eq(qualifications.id, qualificationId));
  if (!row?.key) return null;
  const listed = row.status === "active" && row.archivedAt === null;
  if (!listed && !canSeeDrafts) return null;
  return { key: row.key, listed };
}
