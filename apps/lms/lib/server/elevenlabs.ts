import { ElevenLabsClient, ElevenLabsError } from "@elevenlabs/elevenlabs-js";

/**
 * ElevenLabs text-to-speech (server only; the key never reaches the browser).
 * Config from env only: ELEVENLABS_API_KEY. Next.js loads it from .env /
 * .env.local in development and from the Vercel project in production; the
 * CLI scripts get it from the environment they run in.
 */
export function readElevenLabsKey(
  env: Record<string, string | undefined> = process.env,
): string | null {
  // ELEVEN_LABS_API_KEY is accepted too: an easy spelling to reach for.
  return env.ELEVENLABS_API_KEY || env.ELEVEN_LABS_API_KEY || null;
}

export type SpeechRequest = {
  text: string;
  voiceId: string;
  modelId: string;
  /** ISO 639-1 code passed to ElevenLabs to guide pronunciation. */
  languageCode: string;
  outputFormat: "mp3_44100_64" | "mp3_44100_128";
};

/** Anything that turns text into audio bytes (ElevenLabs in production, a fake in tests). */
export interface SpeechEngine {
  synthesize(req: SpeechRequest): Promise<Uint8Array>;
}

/** A failed synthesis, with a short code that is safe to store and log (never the text). */
export class SpeechError extends Error {
  constructor(public readonly code: string) {
    super(`Speech generation failed (${code})`);
    this.name = "SpeechError";
  }
}

/** The ElevenLabs engine, or null when the key is not configured. */
export function elevenLabsEngine(
  env: Record<string, string | undefined> = process.env,
): SpeechEngine | null {
  const apiKey = readElevenLabsKey(env);
  if (!apiKey) return null;
  const client = new ElevenLabsClient({ apiKey });
  return {
    async synthesize(req) {
      try {
        const stream = await client.textToSpeech.convert(req.voiceId, {
          text: req.text,
          modelId: req.modelId,
          languageCode: req.languageCode,
          outputFormat: req.outputFormat,
        });
        return new Uint8Array(await new Response(stream).arrayBuffer());
      } catch (e) {
        if (e instanceof ElevenLabsError) {
          throw new SpeechError(e.statusCode ? `http_${e.statusCode}` : "api_error");
        }
        throw new SpeechError("network");
      }
    },
  };
}
