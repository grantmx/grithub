import { runCron } from "@/lib/server/cron";
import { elevenLabsEngine } from "@/lib/server/elevenlabs";
import { evidenceStore } from "@/lib/server/evidenceStore";
import { generatePendingSectionAudio } from "@/lib/server/sectionAudio";

// Vercel Cron, daily 01:30 UTC (03:30 SAST): reads aloud the audio scripts of
// sections approved since the last run (design decision 2026-12-03). Each item
// is one ElevenLabs request; the rest wait for the next run or the
// `content:audio` CLI. Output is counts only.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export function GET(req: Request): Promise<Response> {
  return runCron(req, async (ctx) => {
    const engine = elevenLabsEngine();
    const store = evidenceStore();
    if (!engine || store.kind === "none") return { skipped: "not_configured" };
    return generatePendingSectionAudio(ctx, { engine, store, limit: 15 });
  });
}
