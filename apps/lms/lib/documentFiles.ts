import { ALLOWED_TYPES, MAX_FILE_BYTES } from "@/lib/evidenceRules";

/**
 * Files attached to manual Form 5 documents (owner decision 2026-12-22):
 * PDF, photo (JPEG, PNG, WebP), Word or Excel, up to 20 MB. Pure, so the
 * browser (helpful messages) and the server (enforcement) share the rules.
 */
export const DOCUMENT_FILE_TYPES: readonly string[] = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];
export const DOCUMENT_FILE_MAX_BYTES = MAX_FILE_BYTES;
export const DOCUMENT_FILE_HELP = "PDF, photo (JPEG, PNG or WebP), Word or Excel, up to 20 MB";
export const documentFilePrefix = (itemCode: string) => `compliance/${itemCode}/`;

export const DOCUMENT_ACCEPT = DOCUMENT_FILE_TYPES.flatMap((mime) => [mime, ...(ALLOWED_TYPES[mime] ?? []).map((e) => `.${e}`)]).join(",");

/** The MIME type for a chosen file: the browser's, or one worked out from the extension when it sends none. */
export function documentMimeType(name: string, declared: string): string {
  if (DOCUMENT_FILE_TYPES.includes(declared)) return declared;
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return DOCUMENT_FILE_TYPES.find((m) => (ALLOWED_TYPES[m] ?? []).includes(ext)) ?? declared;
}

export function documentFileProblem(name: string, mimeType: string, size: number): string | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (!DOCUMENT_FILE_TYPES.includes(mimeType) || !(ALLOWED_TYPES[mimeType] ?? []).includes(ext))
    return `That file type isn't accepted. Use a ${DOCUMENT_FILE_HELP}.`;
  if (size <= 0) return "That file is empty.";
  if (size > DOCUMENT_FILE_MAX_BYTES) return "That file is bigger than 20 MB.";
  return null;
}

/**
 * The storage path for a chosen file. Plain ASCII only: the Blob SDK mangles
 * other characters when it signs a link (a macOS screenshot name has a narrow
 * no-break space before "AM"), so the file could be stored but never opened.
 * The person's own file name is kept separately for display.
 */
export function documentStoragePath(itemCode: string, fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const ext = dot > 0 ? fileName.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) : "";
  const stem = (dot > 0 ? fileName.slice(0, dot) : fileName)
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);
  return `${documentFilePrefix(itemCode)}${stem || "document"}${ext ? `.${ext}` : ""}`;
}
