import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { inflateRawSync } from "node:zlib";
import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import sharp from "sharp";
import { libraryResources } from "db";
import type { AccessContext } from "@/lib/access";
import {
  OFFICE_PREVIEW_ENTRIES,
  OFFICE_ZIP_EXTS,
  PICTURE_MAX_BYTES,
  THUMB_HEIGHT,
  THUMB_WIDTH,
  extensionOf,
  fileTypeOf,
  parsePicturePathname,
  signatureMatches,
} from "@/lib/library";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { sha256Hex } from "./crypto";
import { evidenceStore } from "./evidenceStore";
import { LibraryError, MANAGE, openable } from "./library";

/**
 * Library pictures (design.md §14, 2026-12-15). Every item gets a 640×360
 * JPEG in private storage, made automatically:
 * - image files: the image itself;
 * - PDFs: page 1 (when a PDF renderer is installed, see `renderPdf`);
 * - Word, PowerPoint, Excel and OpenDocument files: the preview picture saved
 *   inside the file, when there is one;
 * - website links: the page's share image (og:image), else its app icon on a
 *   plain background, copied to our storage so learners' browsers never
 *   contact the site just by viewing the Library;
 * - videos keep their provider's picture (thumbnail_url).
 * Anything without one shows its type tile. Staff may replace any picture with
 * their own (PNG/JPG, cropped to 16:9) and go back to the automatic one.
 */

type Ctx = ServerCtx;
type Row = typeof libraryResources.$inferSelect;

// --- Image processing --------------------------------------------------------------

/** Any picture → 640×360 JPEG. `top` keeps the top of documents (page headings); `attention` centres on the busiest part. */
export async function toThumb(
  bytes: Uint8Array,
  position: "top" | "attention" = "attention",
): Promise<Uint8Array> {
  const out = await sharp(Buffer.from(bytes), {
    limitInputPixels: 40_000_000,
    failOn: "error",
  })
    .rotate()
    .resize(THUMB_WIDTH, THUMB_HEIGHT, {
      fit: "cover",
      position: position === "top" ? "top" : sharp.strategy.attention,
    })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 78, mozjpeg: true })
    .toBuffer();
  return new Uint8Array(out);
}

/** A site's icon centred on a plain light background (no share image). */
async function iconThumb(bytes: Uint8Array): Promise<Uint8Array> {
  const icon = await sharp(Buffer.from(bytes), {
    limitInputPixels: 4_000_000,
    failOn: "error",
  })
    .resize(144, 144, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
  const out = await sharp({
    create: {
      width: THUMB_WIDTH,
      height: THUMB_HEIGHT,
      channels: 3,
      background: "#eef0f3",
    },
  })
    .composite([{ input: icon, gravity: "center" }])
    .jpeg({ quality: 80 })
    .toBuffer();
  return new Uint8Array(out);
}

// --- Office files: the preview saved inside the zip -------------------------------------

const MAX_ENTRY_BYTES = 10 * 1024 * 1024;

/** Read one named entry from a zip (stored or deflated); null if absent or unreadable. Never extracts anything else. */
export function readZipEntry(
  zip: Uint8Array,
  names: readonly string[],
): Uint8Array | null {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const u16 = (o: number) => view.getUint16(o, true);
  const u32 = (o: number) => view.getUint32(o, true);
  // End of central directory: within the last 64 KB + 22 bytes.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--) {
    if (u32(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = u16(eocd + 10);
  let p = u32(eocd + 16);
  for (let n = 0; n < count && p + 46 <= zip.length; n++) {
    if (u32(p) !== 0x02014b50) return null;
    const method = u16(p + 10);
    const compressed = u32(p + 20);
    const size = u32(p + 24);
    const nameLen = u16(p + 28);
    const next = p + 46 + nameLen + u16(p + 30) + u16(p + 32);
    const name = new TextDecoder().decode(
      zip.subarray(p + 46, p + 46 + nameLen),
    );
    if (names.includes(name)) {
      const local = u32(p + 42);
      if (
        local + 30 > zip.length ||
        u32(local) !== 0x04034b50 ||
        size > MAX_ENTRY_BYTES
      )
        return null;
      const start = local + 30 + u16(local + 26) + u16(local + 28);
      const data = zip.subarray(start, start + compressed);
      if (data.length !== compressed) return null;
      try {
        if (method === 0) return data;
        if (method === 8)
          return new Uint8Array(
            inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES }),
          );
      } catch {
        return null;
      }
      return null;
    }
    p = next;
  }
  return null;
}

/** The first preview picture found in an Office/OpenDocument file (JPEG or PNG only). */
export function officePreview(bytes: Uint8Array): Uint8Array | null {
  for (const name of OFFICE_PREVIEW_ENTRIES) {
    const entry = readZipEntry(bytes, [name]);
    if (
      entry &&
      (signatureMatches(fileTypeOf("x.png")!, entry) ||
        signatureMatches(fileTypeOf("x.jpg")!, entry))
    )
      return entry;
  }
  return null;
}

// --- Websites: share image, fetched safely ----------------------------------------------

/** True for addresses on the public internet (not private, loopback, link-local, CGNAT or reserved). */
export function isPublicAddress(ip: string): boolean {
  const v4 = (a: string) => {
    const [x, y] = a.split(".").map(Number) as [number, number];
    return !(
      x === 0 ||
      x === 10 ||
      x === 127 ||
      (x === 100 && y >= 64 && y <= 127) ||
      (x === 169 && y === 254) ||
      (x === 172 && y >= 16 && y <= 31) ||
      (x === 192 && y === 168) ||
      (x === 192 && y === 0) ||
      (x === 198 && (y === 18 || y === 19)) ||
      x >= 224
    );
  };
  if (isIP(ip) === 4) return v4(ip);
  if (isIP(ip) !== 6) return false;
  const a = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  if (mapped) return v4(mapped[1]!);
  return !(
    a === "::" ||
    a === "::1" ||
    /^f[cd]/.test(a) ||
    /^fe[89ab]/.test(a) ||
    a.startsWith("ff") ||
    a.startsWith("64:ff9b:") ||
    a.startsWith("2001:db8")
  );
}

export type Fetched = { bytes: Uint8Array; contentType: string; url: string };
/** Fetches a public https address, or throws. Injected in tests. */
export type SafeFetch = (
  url: string,
  opts: { maxBytes: number; accept: string },
) => Promise<Fetched>;

/**
 * Server-side fetch for website pictures: https only, port 443, every address
 * the name resolves to must be public, at most 3 redirects (each checked
 * again), 5 seconds, and a size cap. No cookies or personal data are sent.
 */
export const safeFetch: SafeFetch = async (start, { maxBytes, accept }) => {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(url);
    if (
      u.protocol !== "https:" ||
      (u.port && u.port !== "443") ||
      u.username ||
      u.password
    )
      throw new Error("not allowed");
    const host = u.hostname.replace(/^\[|\]$/g, "");
    const addresses = isIP(host)
      ? [host]
      : (await lookup(host, { all: true })).map((a) => a.address);
    if (addresses.length === 0 || !addresses.every(isPublicAddress))
      throw new Error("not public");
    const res = await fetch(u, {
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
      headers: {
        Accept: accept,
        "User-Agent": "Mozilla/5.0 (compatible; LibraryPreview/1.0)",
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) throw new Error("bad redirect");
      url = new URL(next, u).toString();
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`status ${res.status}`);
    const declared = Number(res.headers.get("content-length") ?? "0");
    if (declared > maxBytes) throw new Error("too large");
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("too large");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let o = 0;
    for (const c of chunks) {
      bytes.set(c, o);
      o += c.byteLength;
    }
    return {
      bytes,
      contentType: res.headers.get("content-type") ?? "",
      url: u.toString(),
    };
  }
  throw new Error("too many redirects");
};

const decodeEntities = (v: string) =>
  v
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(
    /([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g,
  )) {
    out[m[1]!.toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? "");
  }
  return out;
}

/** The page's share image and app icon (absolute https addresses), from its <head>. */
export function siteImages(
  html: string,
  pageUrl: string,
): { image: string | null; icon: string | null } {
  const head = html.slice(0, 300_000);
  const abs = (v: string | undefined) => {
    if (!v) return null;
    try {
      const u = new URL(v.trim(), pageUrl);
      return u.protocol === "https:" ? u.toString() : null;
    } catch {
      return null;
    }
  };
  let image: string | null = null;
  let icon: string | null = null;
  const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => attrs(m[0]));
  for (const key of [
    "og:image:secure_url",
    "og:image",
    "og:image:url",
    "twitter:image",
    "twitter:image:src",
  ]) {
    const hit = metas.find(
      (a) => (a.property ?? a.name ?? "").toLowerCase() === key && a.content,
    );
    if (hit && (image = abs(hit.content))) break;
  }
  const links = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => attrs(m[0]));
  for (const rel of [
    "apple-touch-icon",
    "apple-touch-icon-precomposed",
    "icon",
  ]) {
    const hit = links.find(
      (a) =>
        (a.rel ?? "").toLowerCase().split(/\s+/).includes(rel) &&
        a.href &&
        !/\.ico(\?|$)/i.test(a.href),
    );
    if (hit && (icon = abs(hit.href))) break;
  }
  return { image, icon };
}

/** A website's picture: its share image, else its icon on a plain background, else null. */
export async function sitePicture(
  pageUrl: string,
  fetchUrl: SafeFetch,
): Promise<Uint8Array | null> {
  const page = await fetchUrl(pageUrl, {
    maxBytes: 1_000_000,
    accept: "text/html,application/xhtml+xml",
  });
  if (!/html/i.test(page.contentType)) return null;
  const { image, icon } = siteImages(
    new TextDecoder().decode(page.bytes),
    page.url,
  );
  const get = (u: string) =>
    fetchUrl(u, { maxBytes: 5_000_000, accept: "image/*" });
  if (image) {
    try {
      return await toThumb((await get(image)).bytes, "attention");
    } catch {
      // Fall back to the icon.
    }
  }
  if (icon) {
    try {
      return await iconThumb((await get(icon)).bytes);
    } catch {
      return null;
    }
  }
  return null;
}

// --- Making and keeping pictures ----------------------------------------------------------

export type ThumbDeps = {
  fetchUrl: SafeFetch;
  /**
   * Draws page 1 of a PDF as PNG/JPEG bytes. Not installed yet (needs the
   * pdfjs-dist and @napi-rs/canvas packages), so PDFs show their type tile.
   */
  renderPdf?: (bytes: Uint8Array) => Promise<Uint8Array | null>;
};

export const defaultThumbDeps: ThumbDeps = { fetchUrl: safeFetch };

const thumbKey = (id: string, bytes: Uint8Array) =>
  `library-thumbs/${id}/${sha256Hex(bytes).slice(0, 16)}.jpg`;

/** Save a new picture (replacing the previous one) or, with null, just note that we tried. */
async function keep(
  ctx: Ctx,
  row: Row,
  made: Uint8Array | null,
  custom: boolean,
) {
  const store = evidenceStore();
  if (!made) {
    await ctx.db
      .update(libraryResources)
      .set({ thumbnailCheckedAt: ctx.now() })
      .where(eq(libraryResources.id, row.id));
    return;
  }
  const key = thumbKey(row.id, made);
  if (key !== row.thumbnailKey && !(await store.head(key)))
    await store.put(key, made, "image/jpeg");
  await ctx.db
    .update(libraryResources)
    .set({
      thumbnailKey: key,
      thumbnailCustom: custom,
      thumbnailCheckedAt: ctx.now(),
    })
    .where(eq(libraryResources.id, row.id));
  if (row.thumbnailKey && row.thumbnailKey !== key)
    await store.remove(row.thumbnailKey);
}

/** Make the automatic picture for one item (never replaces a staff member's own). Errors leave the type tile. */
export async function makeAutomaticThumbnail(
  ctx: Ctx,
  id: string,
  deps: ThumbDeps = defaultThumbDeps,
): Promise<"made" | "none" | "custom"> {
  const [row] = await ctx.db
    .select()
    .from(libraryResources)
    .where(eq(libraryResources.id, id));
  if (!row)
    throw new LibraryError("not_found", "That resource no longer exists.");
  if (row.thumbnailCustom) return "custom";
  let made: Uint8Array | null = null;
  try {
    if (row.kind === "document" && row.storageKey) {
      const ext = extensionOf(row.fileName ?? row.storageKey);
      const bytes = await evidenceStore().read(row.storageKey);
      if (bytes) {
        if (ext === "png" || ext === "jpg" || ext === "jpeg")
          made = await toThumb(bytes, "attention");
        else if (ext === "pdf" && deps.renderPdf) {
          const page = await deps.renderPdf(bytes);
          if (page) made = await toThumb(page, "top");
        } else if (OFFICE_ZIP_EXTS.has(ext)) {
          const preview = officePreview(bytes);
          if (preview) made = await toThumb(preview, "top");
        }
      }
    } else if (row.kind === "link" && row.url) {
      made = await sitePicture(row.url, deps.fetchUrl);
    }
  } catch {
    made = null;
  }
  await keep(ctx, row, made, false);
  return made ? "made" : "none";
}

/** Daily job: make missing pictures (files and links), retrying failures after 7 days. */
export async function fillMissingLibraryThumbnails(
  ctx: Ctx,
  deps: ThumbDeps = defaultThumbDeps,
  limit = 25,
) {
  const weekAgo = new Date(ctx.now().getTime() - 7 * 86_400_000);
  const rows = await ctx.db
    .select({ id: libraryResources.id })
    .from(libraryResources)
    .where(
      and(
        isNull(libraryResources.thumbnailKey),
        eq(libraryResources.thumbnailCustom, false),
        inArray(libraryResources.kind, ["document", "link"]),
        or(
          isNull(libraryResources.thumbnailCheckedAt),
          lt(libraryResources.thumbnailCheckedAt, weekAgo),
        ),
      ),
    )
    .limit(limit);
  let made = 0;
  for (const r of rows)
    if ((await makeAutomaticThumbnail(ctx, r.id, deps)) === "made") made++;
  return { checked: rows.length, made };
}

async function existingRow(ctx: Ctx, id: string): Promise<Row> {
  const [row] = await ctx.db
    .select()
    .from(libraryResources)
    .where(eq(libraryResources.id, id));
  if (!row)
    throw new LibraryError("not_found", "That resource no longer exists.");
  return row;
}

/** "Refresh picture" in the manager: make the automatic picture again now. */
export async function refreshLibraryPicture(
  ctx: Ctx,
  actor: AccessContext | null,
  id: string,
  deps: ThumbDeps = defaultThumbDeps,
) {
  await authorize(ctx, actor, MANAGE, "library.refreshPicture");
  await existingRow(ctx, id);
  return makeAutomaticThumbnail(ctx, id, deps);
}

/** A staff member's own picture (uploaded directly to `library-pictures/…`): checked, cropped to 16:9, kept. */
export async function setLibraryPicture(
  ctx: Ctx,
  actor: AccessContext | null,
  id: string,
  pathname: string,
): Promise<void> {
  const a = await authorize(ctx, actor, MANAGE, "library.setPicture");
  const row = await existingRow(ctx, id);
  const name = parsePicturePathname(pathname);
  const type = name ? fileTypeOf(name) : null;
  if (!name || !type)
    throw new LibraryError("invalid", "Upload path not allowed.");
  const store = evidenceStore();
  const reject = async (reason: string): Promise<never> => {
    await store.remove(pathname);
    await writeAudit(ctx, {
      action: "library.picture.rejected",
      actorId: a.userId,
      entityType: "library_resource",
      entityId: id,
      after: { reason },
    });
    throw new LibraryError(
      "invalid",
      "Use a PNG or JPG picture of up to 5 MB.",
    );
  };
  const obj = await store.head(pathname);
  if (!obj)
    throw new LibraryError(
      "invalid",
      "The upload didn't finish. Please try again.",
    );
  if (
    obj.size === 0 ||
    obj.size > PICTURE_MAX_BYTES ||
    obj.contentType !== type.mime
  )
    return reject("type_or_size");
  const bytes = await store.read(pathname);
  if (!bytes || !signatureMatches(type, bytes)) return reject("content");
  let made: Uint8Array;
  try {
    made = await toThumb(bytes, "attention");
  } catch {
    return reject("unreadable");
  }
  await store.remove(pathname);
  await keep(ctx, row, made, true);
  await writeAudit(ctx, {
    action: "library.picture.changed",
    actorId: a.userId,
    entityType: "library_resource",
    entityId: id,
  });
}

/** "Use automatic picture": drop the staff member's own picture and make the automatic one. */
export async function resetLibraryPicture(
  ctx: Ctx,
  actor: AccessContext | null,
  id: string,
  deps: ThumbDeps = defaultThumbDeps,
) {
  const a = await authorize(ctx, actor, MANAGE, "library.resetPicture");
  const row = await existingRow(ctx, id);
  if (row.thumbnailKey) await evidenceStore().remove(row.thumbnailKey);
  await ctx.db
    .update(libraryResources)
    .set({
      thumbnailKey: null,
      thumbnailCustom: false,
      thumbnailCheckedAt: null,
    })
    .where(eq(libraryResources.id, id));
  await writeAudit(ctx, {
    action: "library.picture.reset",
    actorId: a.userId,
    entityType: "library_resource",
    entityId: id,
  });
  return makeAutomaticThumbnail(ctx, id, deps);
}

/** The stored picture for /library/:id/thumbnail (same visibility as the item). */
export async function libraryThumbnailBytes(
  ctx: Ctx,
  actor: AccessContext | null,
  id: string,
): Promise<Uint8Array> {
  // Public like the library itself (2026-12-16): hidden items only for managers.
  const row = await openable(ctx, actor, id);
  const bytes = row.thumbnailKey
    ? await evidenceStore().read(row.thumbnailKey)
    : null;
  if (!bytes) throw new LibraryError("not_found", "Not found");
  return bytes;
}
