// Read section audio scripts aloud with ElevenLabs (lib/server/sectionAudio.ts).
// Only sections whose text is published (approved) are narrated, and only when
// their script, the voice or the model changed since the last run.
//
// Report (counts only; writes nothing, makes no ElevenLabs requests):
//   DATABASE_URL=<url> yarn workspace lms content:audio
//
// Generate (an SDP admin with an active passkey; spends ElevenLabs credits):
//   DATABASE_URL=<url> ELEVENLABS_API_KEY=<key> BLOB_READ_WRITE_TOKEN=<token> \
//     yarn workspace lms content:audio --generate --actor you@example.org [--limit 50]
//
// Output is ids-free counts: never script text or personal data.
import { createDb } from "db";
import { AccessDeniedError } from "@/lib/server/auth";
import { ImportError, actorContextForCli } from "@/lib/server/contentImport";
import { elevenLabsEngine } from "@/lib/server/elevenlabs";
import { evidenceStore } from "@/lib/server/evidenceStore";
import {
  NARRATION,
  StorageUnavailableError,
  narrationStatus,
  runNarration,
} from "@/lib/server/sectionAudio";

function usage(): never {
  console.error(
    "Usage: yarn workspace lms content:audio [--generate --actor <your sign-in email>] [--limit <n>]",
  );
  process.exit(2);
}

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (!v || v.startsWith("--")) usage();
  return v;
}

async function main() {
  const args = process.argv.slice(2);
  const generate = args.includes("--generate");
  const actorId = arg(args, "--actor");
  const limit = Number(arg(args, "--limit") ?? "50");
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) usage();

  const { db, close } = createDb();
  try {
    const ctx = { db, ipHash: null, now: () => new Date() };
    const before = await narrationStatus(ctx);
    console.log(
      `Voice ${NARRATION.voiceId} · model ${NARRATION.modelId} · ${NARRATION.outputFormat}`,
    );
    console.log(
      `Sections with an audio script: ${before.sectionsWithScript} (published: ${before.publishedWithScript})\n` +
        `Narration: ${before.ready} ready, ${before.pending} pending, ${before.failed} failed\n` +
        `To generate: ${before.toGenerate} (~${before.charactersToGenerate.toLocaleString("en-ZA")} characters / credits)`,
    );
    if (!generate) return;

    if (!actorId) {
      console.error(
        "\n--generate needs --actor <your sign-in email> (an SDP admin).",
      );
      process.exitCode = 2;
      return;
    }
    const engine = elevenLabsEngine();
    const store = evidenceStore();
    if (!engine) throw new Error("ELEVENLABS_API_KEY is not set.");
    if (store.kind === "none")
      throw new Error(
        "BLOB_READ_WRITE_TOKEN is not set (narration is stored in the private Blob store).",
      );

    const actor = await actorContextForCli(db, actorId);
    const r = await runNarration(ctx, actor, { engine, store, limit });
    console.log(
      `\nQueued ${r.queued}. Generated ${r.generated}, failed ${r.failed}, skipped ${r.skipped} ` +
        `(${r.characters.toLocaleString("en-ZA")} characters sent).`,
    );
    if (r.stopped === "storage")
      console.log(
        "Stopped early: an MP3 couldn't be saved to the Blob store, so no more were made. " +
          "Check BLOB_READ_WRITE_TOKEN (it must be the LMS project's store) and run again.",
      );
    if (r.failed)
      console.log(
        "Failed items are retried on the next run (up to 3 attempts); the audit log has each error code.",
      );
  } catch (e) {
    if (e instanceof StorageUnavailableError) {
      console.error(
        `${e.message}\nNo ElevenLabs requests were made. Check BLOB_READ_WRITE_TOKEN ` +
          "(it must be the LMS project's private store) and run again.",
      );
      process.exitCode = 1;
    } else if (e instanceof ImportError) {
      console.error(e.message);
      process.exitCode = 1;
    } else if (e instanceof AccessDeniedError) {
      console.error(
        `Not allowed (${e.decision.result}): the actor must be an active SDP admin with a passkey.`,
      );
      process.exitCode = 1;
    } else throw e;
  } finally {
    await close();
  }
}

void main();
