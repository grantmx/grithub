import { createHash } from "node:crypto";
import sharp from "sharp";
import type { Finding } from "@/lib/contentImport/text";
import type { EvidenceStore } from "./evidenceStore";

/**
 * Course cover images (ADR-023; design.md §14, 2026-12-06). Any JPG, PNG or
 * WebP up to 4 MB is cropped from the centre to 16:9 and re-encoded as a
 * 640×360 WebP. Re-encoding drops every bit of metadata (EXIF location,
 * camera serials) and anything hidden in the original file. Covers live in
 * the private Blob store under course-covers/ and are only served through
 * /learn/courses/:id/cover, which checks the course is published.
 */

export const COVER_MAX_BYTES = 4_000_000;
export const COVER_WIDTH = 640;
export const COVER_HEIGHT = 360;
export const COVER_ALT_MAX = 200;
const COVER_QUALITY = 60;
/** Refuse decompression bombs: 40 megapixels is far beyond any phone photo. */
const MAX_INPUT_PIXELS = 40_000_000;
const ACCEPTED = new Set(["jpeg", "png", "webp"]);

export class CoverError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CoverError";
  }
}

export type ProcessedCover = { bytes: Uint8Array; hash: string };

/** Validate and re-encode one uploaded image. Throws CoverError with a plain message. */
export async function processCover(input: Uint8Array): Promise<ProcessedCover> {
  if (input.byteLength === 0) throw new CoverError("Choose an image first.");
  if (input.byteLength > COVER_MAX_BYTES) {
    throw new CoverError(`The image is larger than ${COVER_MAX_BYTES / 1_000_000} MB.`);
  }
  let format: string | undefined;
  try {
    format = (await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata()).format;
  } catch {
    throw new CoverError("This isn't a readable image. Use a JPG, PNG or WebP.");
  }
  if (!format || !ACCEPTED.has(format)) {
    throw new CoverError("Use a JPG, PNG or WebP image.");
  }
  let out: Buffer;
  try {
    out = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
      .rotate() // honour the camera's orientation before the metadata goes
      .resize(COVER_WIDTH, COVER_HEIGHT, { fit: "cover", position: "centre" })
      .webp({ quality: COVER_QUALITY })
      .toBuffer();
  } catch {
    throw new CoverError("This image couldn't be processed. Try another one.");
  }
  const bytes = new Uint8Array(out);
  return { bytes, hash: createHash("sha256").update(bytes).digest("hex").slice(0, 16) };
}

/** Content-addressed key: a replaced cover gets a new key (no stale caches). */
export function coverKey(qualificationId: string, hash: string): string {
  return `course-covers/${qualificationId}/${hash}.webp`;
}

/** Store a processed cover (idempotent for the same image). Returns its key. */
export async function storeCover(
  store: EvidenceStore,
  qualificationId: string,
  cover: ProcessedCover,
): Promise<string> {
  const key = coverKey(qualificationId, cover.hash);
  if (!(await store.head(key))) await store.put(key, cover.bytes, "image/webp");
  return key;
}

/** Alt text: trimmed, 1–200 characters. */
export function cleanAlt(raw: unknown): string {
  const alt = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!alt) throw new CoverError("Describe the image for people who can't see it (alt text).");
  if (alt.length > COVER_ALT_MAX) throw new CoverError(`Alt text is ${alt.length} characters; the most is ${COVER_ALT_MAX}.`);
  return alt;
}

/**
 * The cover named by an import package, decoded and re-encoded (ADR-023). A
 * broken or disguised file becomes an error finding on the report rather
 * than a failed import. Used by Staff → Import a course and the CLI.
 */
export async function packageCover(
  file: string | undefined,
  assets: ReadonlyMap<string, Uint8Array>,
): Promise<{ cover: ProcessedCover | null; findings: Finding[] }> {
  const bytes = file ? assets.get(file) : undefined;
  if (!file || !bytes) return { cover: null, findings: [] };
  try {
    return { cover: await processCover(bytes), findings: [] };
  } catch (e) {
    return {
      cover: null,
      findings: [{ level: "error", code: "cover", where: file, message: e instanceof CoverError ? e.message : "The cover image couldn't be processed." }],
    };
  }
}
