/**
 * Digital library helpers shared by the server and the browser (design.md
 * §14, 2026-12-15): the file types staff may upload, safe storage names, file
 * signature checks, and YouTube/Vimeo links. Pure: no Next.js or database
 * imports.
 */

export const LIBRARY_MAX_BYTES = 50 * 1024 * 1024;
export const LIBRARY_TITLE_MAX = 200;
export const LIBRARY_DESCRIPTION_MAX = 1000;
export const LIBRARY_CATEGORY_MAX = 60;

type Signature = "pdf" | "zip" | "ole" | "png" | "jpeg" | "text";

export type LibraryFileType = {
  /** What learners see, e.g. "PDF" or "Word". */
  label: string;
  /** The content type stored with the file (fixed by extension, not the browser). */
  mime: string;
  /** Browsers can show it in a tab (View), not only download it. */
  viewable: boolean;
  signature: Signature;
};

/** Allowed uploads by extension (design.md §14, 2026-12-15). */
export const LIBRARY_FILE_TYPES: Record<string, LibraryFileType> = {
  pdf: {
    label: "PDF",
    mime: "application/pdf",
    viewable: true,
    signature: "pdf",
  },
  doc: {
    label: "Word",
    mime: "application/msword",
    viewable: false,
    signature: "ole",
  },
  docx: {
    label: "Word",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    viewable: false,
    signature: "zip",
  },
  odt: {
    label: "Document",
    mime: "application/vnd.oasis.opendocument.text",
    viewable: false,
    signature: "zip",
  },
  ppt: {
    label: "PowerPoint",
    mime: "application/vnd.ms-powerpoint",
    viewable: false,
    signature: "ole",
  },
  pptx: {
    label: "PowerPoint",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    viewable: false,
    signature: "zip",
  },
  odp: {
    label: "Slides",
    mime: "application/vnd.oasis.opendocument.presentation",
    viewable: false,
    signature: "zip",
  },
  xls: {
    label: "Excel",
    mime: "application/vnd.ms-excel",
    viewable: false,
    signature: "ole",
  },
  xlsx: {
    label: "Excel",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    viewable: false,
    signature: "zip",
  },
  ods: {
    label: "Spreadsheet",
    mime: "application/vnd.oasis.opendocument.spreadsheet",
    viewable: false,
    signature: "zip",
  },
  csv: { label: "CSV", mime: "text/csv", viewable: false, signature: "text" },
  png: { label: "Image", mime: "image/png", viewable: true, signature: "png" },
  jpg: {
    label: "Image",
    mime: "image/jpeg",
    viewable: true,
    signature: "jpeg",
  },
  jpeg: {
    label: "Image",
    mime: "image/jpeg",
    viewable: true,
    signature: "jpeg",
  },
  zip: {
    label: "ZIP",
    mime: "application/zip",
    viewable: false,
    signature: "zip",
  },
};

/** For the file picker's accept attribute. */
export const LIBRARY_ACCEPT = Object.keys(LIBRARY_FILE_TYPES)
  .map((e) => `.${e}`)
  .join(",");

export function extensionOf(name: string): string {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(name);
  return m ? m[1]!.toLowerCase() : "";
}

export function fileTypeOf(name: string): LibraryFileType | null {
  return LIBRARY_FILE_TYPES[extensionOf(name)] ?? null;
}

/** The type's label for a stored content type (older rows may lack a file name). */
export function fileTypeForMime(mime: string | null): LibraryFileType | null {
  return Object.values(LIBRARY_FILE_TYPES).find((t) => t.mime === mime) ?? null;
}

/**
 * A storage-safe file name that keeps the original's readable part and its
 * extension (it becomes the downloaded file's name): letters, digits, dot,
 * dash, underscore and space; at most 120 characters.
 */
export function safeFileName(name: string): string {
  const ext = extensionOf(name);
  const base = (ext ? name.slice(0, -(ext.length + 1)) : name)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w .-]+/g, "-")
    .replace(/[\s-]{2,}/g, "-")
    .replace(/^[\s.-]+|[\s.-]+$/g, "")
    .slice(0, 110);
  return `${base || "file"}${ext ? `.${ext}` : ""}`;
}

/** The title to suggest for an upload: the file name without its extension, tidied. */
export function titleFromFileName(name: string): string {
  const ext = extensionOf(name);
  return (ext ? name.slice(0, -(ext.length + 1)) : name)
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LIBRARY_TITLE_MAX);
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATH = new RegExp(`^library/${UUID}/([\\w .-]{1,120})$`);

/** `library/<random uuid>/<safe file name>`; the folder keeps names from clashing. */
export function libraryPathname(folder: string, fileName: string): string {
  return `library/${folder}/${safeFileName(fileName)}`;
}

/** The file name inside a valid library pathname, or null. */
export function parseLibraryPathname(pathname: string): string | null {
  const m = PATH.exec(pathname);
  if (!m || m[1]!.includes("..") || m[1] !== safeFileName(m[1]!)) return null;
  return m[1]!;
}

const starts = (bytes: Uint8Array, sig: number[]) =>
  sig.every((b, i) => bytes[i] === b);

/** Does the file's content match its type? Stops renamed executables and the like. */
export function signatureMatches(
  type: LibraryFileType,
  bytes: Uint8Array,
): boolean {
  switch (type.signature) {
    case "pdf":
      return starts(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
    case "zip":
      return starts(bytes, [0x50, 0x4b, 0x03, 0x04]); // PK.. (docx, xlsx, pptx, OpenDocument, zip)
    case "ole":
      return starts(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); // doc, xls, ppt
    case "png":
      return starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "jpeg":
      return starts(bytes, [0xff, 0xd8, 0xff]);
    case "text": {
      // CSV: text with no NUL bytes in the first 64 KB.
      const head = bytes.subarray(0, 65536);
      return head.length > 0 && !head.includes(0);
    }
  }
}

/** "240 KB", "2.4 MB". */
export function formatSize(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

// --- Videos (YouTube and Vimeo) ------------------------------------------------

export type VideoProvider = "youtube" | "vimeo";

export type VideoRef = {
  provider: VideoProvider;
  id: string;
  /** Vimeo unlisted videos need their privacy hash to play. */
  hash?: string;
  /** The link we store: https://www.youtube.com/watch?v=… or https://vimeo.com/…(/hash). */
  url: string;
};

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{1,12}$/;
const VIMEO_HASH = /^[0-9a-f]{6,20}$/;

/** Read a YouTube or Vimeo link (watch, short, embed, youtu.be, player…); null for anything else. */
export function parseVideoUrl(input: string): VideoRef | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  if (
    host === "youtube.com" ||
    host === "youtube-nocookie.com" ||
    host === "youtu.be"
  ) {
    let id: string | null | undefined = null;
    if (host === "youtu.be") id = parts[0];
    else if (parts[0] === "watch") id = u.searchParams.get("v");
    else if (["embed", "shorts", "live", "v"].includes(parts[0] ?? ""))
      id = parts[1];
    if (!id || !YT_ID.test(id)) return null;
    return {
      provider: "youtube",
      id,
      url: `https://www.youtube.com/watch?v=${id}`,
    };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    let id: string | undefined;
    let hash: string | undefined = u.searchParams.get("h") ?? undefined;
    if (host === "player.vimeo.com") {
      if (parts[0] !== "video") return null;
      id = parts[1];
    } else {
      // vimeo.com/123, vimeo.com/123/abcdef (unlisted), vimeo.com/channels/x/123, vimeo.com/groups/x/videos/123
      const i = parts.findIndex((p) => VIMEO_ID.test(p));
      if (i < 0) return null;
      id = parts[i];
      const next = parts[i + 1];
      if (!hash && next && VIMEO_HASH.test(next)) hash = next;
    }
    if (!id || !VIMEO_ID.test(id)) return null;
    if (hash && !VIMEO_HASH.test(hash)) hash = undefined;
    return {
      provider: "vimeo",
      id,
      ...(hash ? { hash } : {}),
      url: `https://vimeo.com/${id}${hash ? `/${hash}` : ""}`,
    };
  }
  return null;
}

/**
 * The player address, loaded only after the learner presses play: YouTube's
 * privacy-enhanced (no-cookie) player and Vimeo's do-not-track player.
 */
export function videoEmbedSrc(
  ref: Pick<VideoRef, "provider" | "id" | "hash">,
): string {
  if (ref.provider === "youtube")
    return `https://www.youtube-nocookie.com/embed/${ref.id}?autoplay=1&rel=0`;
  return `https://player.vimeo.com/video/${ref.id}?autoplay=1&dnt=1${ref.hash ? `&h=${ref.hash}` : ""}`;
}

/** YouTube's standard thumbnail (no lookup needed). Vimeo's comes from its oEmbed answer. */
export function youtubeThumbnail(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/** Only provider image hosts are kept as thumbnails. */
export function safeThumbnail(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" &&
      ["i.ytimg.com", "i.vimeocdn.com"].includes(u.hostname)
      ? u.toString()
      : null;
  } catch {
    return null;
  }
}

/** The oEmbed address that gives a video's title and thumbnail. */
export function oembedUrl(ref: VideoRef): string {
  return ref.provider === "youtube"
    ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(ref.url)}`
    : `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(ref.url)}`;
}

/** An https web address, or null. */
export function httpsUrl(input: string): string | null {
  try {
    const u = new URL(input.trim());
    return u.protocol === "https:" && u.hostname.includes(".")
      ? u.toString()
      : null;
  } catch {
    return null;
  }
}

// --- Pictures (thumbnails) ---------------------------------------------------------

/** Every library picture is stored as a 640×360 (16:9) JPEG. */
export const THUMB_WIDTH = 640;
export const THUMB_HEIGHT = 360;
/** Staff's own pictures: PNG or JPG, up to 5 MB, cropped to 16:9. */
export const PICTURE_MAX_BYTES = 5 * 1024 * 1024;
export const PICTURE_ACCEPT = ".png,.jpg,.jpeg";

/** Colour family of the type tile shown when an item has no picture. */
export type TileTone =
  | "pdf"
  | "word"
  | "powerpoint"
  | "excel"
  | "image"
  | "zip"
  | "link"
  | "video";

const TONE_BY_EXT: Record<string, TileTone> = {
  pdf: "pdf",
  doc: "word",
  docx: "word",
  odt: "word",
  ppt: "powerpoint",
  pptx: "powerpoint",
  odp: "powerpoint",
  xls: "excel",
  xlsx: "excel",
  ods: "excel",
  csv: "excel",
  png: "image",
  jpg: "image",
  jpeg: "image",
  zip: "zip",
};

/** The type tile (design.md §14, 2026-12-15): a colour family and a short label such as "WORD". */
export function tileFor(
  kind: "document" | "link" | "video",
  fileName: string | null,
  host = "",
): { tone: TileTone; label: string } {
  if (kind === "video") return { tone: "video", label: "VIDEO" };
  if (kind === "link") return { tone: "link", label: host || "WEBSITE" };
  const ext = extensionOf(fileName ?? "");
  const type = LIBRARY_FILE_TYPES[ext];
  return {
    tone: TONE_BY_EXT[ext] ?? "zip",
    label: (type?.label ?? "FILE").toUpperCase(),
  };
}

/** Where a file inside an Office/OpenDocument zip keeps its saved preview picture. */
export const OFFICE_PREVIEW_ENTRIES = [
  "docProps/thumbnail.jpeg",
  "docProps/thumbnail.jpg",
  "docProps/thumbnail.png",
  "Thumbnails/thumbnail.png",
];

/** Extensions whose files are zips that may hold a saved preview picture. */
export const OFFICE_ZIP_EXTS = new Set([
  "docx",
  "pptx",
  "xlsx",
  "odt",
  "odp",
  "ods",
]);

const PICTURE_PATH = new RegExp(
  `^library-pictures/${UUID}/([\\w .-]{1,120}\\.(?:png|jpe?g))$`,
  "i",
);

/** `library-pictures/<random uuid>/<safe name>`: a staff member's own picture, before it is processed. */
export function picturePathname(folder: string, fileName: string): string {
  return `library-pictures/${folder}/${safeFileName(fileName)}`;
}

/** The file name inside a valid picture upload path, or null. */
export function parsePicturePathname(pathname: string): string | null {
  const m = PICTURE_PATH.exec(pathname);
  if (!m || m[1]!.includes("..") || m[1] !== safeFileName(m[1]!)) return null;
  return m[1]!;
}
