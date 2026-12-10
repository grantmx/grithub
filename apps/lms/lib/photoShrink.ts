import { MAX_FILE_BYTES } from "./evidenceRules";

/**
 * Shrink phone photos before upload (design.md §14, 2026-12-10): the longest
 * side becomes about 2500 px, saved as JPEG. Photos only (JPEG, WebP, HEIC);
 * PNGs (often screenshots or diagrams), PDFs and documents are never touched.
 * Re-encoding also drops the photo's metadata (such as GPS location).
 */

export const PHOTO_MAX_SIDE = 2500;
export const PHOTO_QUALITY = 0.85;

const SHRINKABLE = new Set(["image/jpeg", "image/webp", "image/heic", "image/heif"]);

export function isShrinkablePhoto(mimeType: string): boolean {
  return SHRINKABLE.has(mimeType);
}

/** The size to draw at: unchanged when already small enough, else scaled to fit `max`. */
export function fitWithin(width: number, height: number, max: number = PHOTO_MAX_SIDE): { width: number; height: number; scaled: boolean } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height, scaled: false };
  const k = max / longest;
  return { width: Math.round(width * k), height: Math.round(height * k), scaled: true };
}

/** "IMG_0042.HEIC" → "IMG_0042.jpg". */
export function jpegName(name: string): string {
  const dot = name.lastIndexOf(".");
  return `${dot > 0 ? name.slice(0, dot) : name}.jpg`;
}

/**
 * Browser only. Returns a smaller JPEG copy, or the original file when it
 * isn't a photo, is already small, can't be decoded here (some browsers can't
 * read HEIC) or wouldn't get smaller.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  if (!isShrinkablePhoto(file.type) || typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap;
  try {
    // EXIF orientation is applied, so portrait photos stay upright.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
  }
  try {
    const size = fitWithin(bitmap.width, bitmap.height);
    // Already small JPEGs stay as they are (no needless quality loss).
    if (!size.scaled && file.type === "image/jpeg") return file;
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const g = canvas.getContext("2d");
    if (!g) return file;
    g.drawImage(bitmap, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", PHOTO_QUALITY));
    if (!blob) return file;
    // HEIC becomes JPEG even if a little bigger, so assessors' browsers can show it.
    const heic = file.type === "image/heic" || file.type === "image/heif";
    if (heic ? blob.size > MAX_FILE_BYTES : blob.size >= file.size) return file;
    return new File([blob], jpegName(file.name), { type: "image/jpeg", lastModified: file.lastModified });
  } finally {
    bitmap.close();
  }
}
