import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  libraryCategories,
  libraryOpens,
  libraryResourceCategories,
  libraryResources,
} from "db";
import type { AccessContext, Requirement } from "@/lib/access";
import {
  LIBRARY_CATEGORY_MAX,
  LIBRARY_DESCRIPTION_MAX,
  LIBRARY_MAX_BYTES,
  LIBRARY_TITLE_MAX,
  fileTypeForMime,
  fileTypeOf,
  formatSize,
  httpsUrl,
  oembedUrl,
  PICTURE_MAX_BYTES,
  type TileTone,
  parseLibraryPathname,
  parsePicturePathname,
  tileFor,
  parseVideoUrl,
  safeThumbnail,
  signatureMatches,
  titleFromFileName,
  type VideoProvider,
  type VideoRef,
  videoEmbedSrc,
  youtubeThumbnail,
} from "@/lib/library";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { sha256Hex } from "./crypto";
import { SIGNED_URL_TTL_MS, evidenceStore } from "./evidenceStore";
import { RATE_LIMITS, enforceRateLimit } from "./ratelimit";

/**
 * Digital library (Form 5 4.2.7; design.md §14, 2026-12-15). Everyone sees
 * every published item: public since 2026-12-16, so links to an item's page
 * (/library/:id) can be shared with people who have no account. Facilitators, SDP admins and super admins
 * manage it (any of them may change any item), from Admin → Library or
 * Staff → Library. Files live in private storage and open only through
 * /library/:id/(view|download), which counts the open. Videos are YouTube or
 * Vimeo, played in the page after a click. Staff see open counts, never names.
 */

export const LIBRARY_MANAGERS = [
  "facilitator",
  "sdp_admin",
  "super_admin",
] as const;
export const MANAGE: Requirement = {
  kind: "roles",
  anyOf: LIBRARY_MANAGERS,
  stepUp: true,
};
/** Reading is public (2026-12-16); signed-in readers are still authorised, for their open counts. */
export const READ: Requirement = { kind: "public" };

export class LibraryError extends Error {
  constructor(
    public readonly code: "not_found" | "invalid",
    message: string,
  ) {
    super(message);
    this.name = "LibraryError";
  }
}

type Ctx = ServerCtx;
const clip = (v: unknown, max: number) =>
  String(v ?? "")
    .trim()
    .slice(0, max);
const isUniqueViolation = (e: unknown) =>
  String((e as { cause?: { code?: string } }).cause?.code) === "23505";

export function canManageLibrary(actor: AccessContext | null): boolean {
  return !!actor && LIBRARY_MANAGERS.some((r) => actor.roles.has(r));
}

/** The reader: the signed-in user (authorised) or null for a visitor. */
async function reader(
  ctx: Ctx,
  actor: AccessContext | null,
  target: string,
): Promise<AccessContext | null> {
  return actor ? authorize(ctx, actor, READ, target) : null;
}

/** Visitors share one open limit per network address (hashed). */
function rateKey(ctx: Ctx, a: AccessContext | null): string {
  return a ? a.userId : `ip:${ctx.ipHash ?? "unknown"}`;
}

// --- What learners see --------------------------------------------------------

export type LibraryCategory = { id: string; name: string };

export type LibraryItem = {
  id: string;
  kind: "document" | "link" | "video";
  title: string;
  description: string | null;
  /** Its categories, in category order; empty = "Other". */
  categoryIds: string[];
  /** Files: "PDF · 2.4 MB"; links: the site's host; videos: "YouTube" or "Vimeo". */
  meta: string;
  /** Files only: browsers can show it (View as well as Download). */
  viewable: boolean;
  /**
   * The item's picture: /library/:id/thumbnail?v=… (stored, private), or a
   * video's provider picture; null = show the type tile.
   */
  thumbnail: string | null;
  /** The type tile's colour family and label (e.g. "WORD"), when there's no picture. */
  tile: { tone: TileTone; label: string };
  /** Staff chose their own picture. */
  customPicture: boolean;
  /** Videos only. */
  video: {
    provider: VideoProvider;
    embedSrc: string;
    thumbnailUrl: string | null;
  } | null;
};

type Row = typeof libraryResources.$inferSelect;

function hostOf(url: string | null): string {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
}

function toItem(r: Row, categoryIds: string[]): LibraryItem {
  const stored = r.thumbnailKey
    ? `/library/${r.id}/thumbnail?v=${r.thumbnailKey
        .split("/")
        .pop()!
        .replace(/\.jpg$/, "")}`
    : null;
  const base = {
    id: r.id,
    title: r.title,
    description: r.description,
    categoryIds,
    thumbnail: stored ?? (r.kind === "video" ? r.thumbnailUrl : null),
    tile: tileFor(r.kind, r.fileName ?? r.storageKey, hostOf(r.url)),
    customPicture: r.thumbnailCustom,
  };
  if (r.kind === "video" && r.videoProvider && r.videoId) {
    const provider = r.videoProvider as VideoProvider;
    const ref = parseVideoUrl(r.url ?? "");
    return {
      ...base,
      kind: "video",
      meta: provider === "youtube" ? "YouTube" : "Vimeo",
      viewable: false,
      video: {
        provider,
        embedSrc: videoEmbedSrc({ provider, id: r.videoId, hash: ref?.hash }),
        thumbnailUrl: r.thumbnailUrl,
      },
    };
  }
  if (r.kind === "document") {
    const type =
      fileTypeOf(r.fileName ?? r.storageKey ?? "") ??
      fileTypeForMime(r.contentType);
    return {
      ...base,
      kind: "document",
      meta: [type?.label ?? "File", formatSize(r.sizeBytes)]
        .filter(Boolean)
        .join(" · "),
      viewable: type?.viewable ?? false,
      video: null,
    };
  }
  return {
    ...base,
    kind: "link",
    meta: hostOf(r.url),
    viewable: false,
    video: null,
  };
}

async function categories(ctx: Pick<Ctx, "db">) {
  return ctx.db
    .select({
      id: libraryCategories.id,
      name: libraryCategories.name,
      // Qualified by hand: Drizzle leaves single-table columns unqualified.
      resources: sql<number>`(select count(*)::int from library_resource_categories rc where rc.category_id = "library_categories"."id")`,
    })
    .from(libraryCategories)
    .orderBy(asc(libraryCategories.sortOrder), asc(libraryCategories.name));
}

/** Each item's category ids, in the categories' order. */
async function categoryLinks(
  ctx: Pick<Ctx, "db">,
): Promise<Map<string, string[]>> {
  const links = await ctx.db
    .select({
      resourceId: libraryResourceCategories.resourceId,
      categoryId: libraryResourceCategories.categoryId,
    })
    .from(libraryResourceCategories)
    .innerJoin(
      libraryCategories,
      eq(libraryCategories.id, libraryResourceCategories.categoryId),
    )
    .orderBy(asc(libraryCategories.sortOrder), asc(libraryCategories.name));
  const byResource = new Map<string, string[]>();
  for (const l of links)
    byResource.set(l.resourceId, [
      ...(byResource.get(l.resourceId) ?? []),
      l.categoryId,
    ]);
  return byResource;
}

/** The Library page: published items for everyone, newest first within each category. */
export async function learnerLibrary(
  ctx: Ctx,
  actor: AccessContext | null,
): Promise<{ categories: LibraryCategory[]; items: LibraryItem[] }> {
  await reader(ctx, actor, "library.list");
  const [cats, links, rows] = await Promise.all([
    categories(ctx),
    categoryLinks(ctx),
    ctx.db
      .select()
      .from(libraryResources)
      .where(eq(libraryResources.published, true))
      .orderBy(
        asc(libraryResources.sortOrder),
        desc(libraryResources.createdAt),
        asc(libraryResources.title),
      ),
  ]);
  return {
    categories: cats.map(({ id, name }) => ({ id, name })),
    items: rows.map((r) => toItem(r, links.get(r.id) ?? [])),
  };
}

export type LibraryResourcePage = {
  item: LibraryItem;
  /** Shown to everyone (false only for library managers checking a hidden item). */
  published: boolean;
  /** The breadcrumb's category: the item's first, or "Other" (id "other"). */
  category: LibraryCategory;
  /** Up to 4 other published items from that category. */
  related: LibraryItem[];
};

export const LIBRARY_RELATED_MAX = 4;
export const LIBRARY_OTHER: LibraryCategory = { id: "other", name: "Other" };

/**
 * One item's page, /library/:id (design.md §14, 2026-12-16): public for
 * published items; hidden ones only for library managers, 404 for everyone
 * else. Viewing the page isn't counted; opening, playing or downloading is.
 */
export async function libraryResource(
  ctx: Ctx,
  actor: AccessContext | null,
  id: string,
): Promise<LibraryResourcePage> {
  const a = await reader(ctx, actor, "library.item");
  const row = await openable(ctx, a, id);
  const { categories: cats, items } = await learnerLibrary(ctx, a);
  const links = await categoryLinks(ctx);
  const item = toItem(row, links.get(row.id) ?? []);
  const known = new Set(cats.map((c) => c.id));
  const firstId = item.categoryIds.find((c) => known.has(c));
  const category = cats.find((c) => c.id === firstId) ?? LIBRARY_OTHER;
  const related = items
    .filter(
      (i) =>
        i.id !== item.id &&
        (firstId
          ? i.categoryIds.includes(firstId)
          : !i.categoryIds.some((c) => known.has(c))),
    )
    .slice(0, LIBRARY_RELATED_MAX);
  return { item, published: row.published, category, related };
}

// --- What staff see -------------------------------------------------------------

export type StaffLibraryItem = LibraryItem & {
  published: boolean;
  /** Links and videos: the stored address (editable). */
  url: string | null;
  fileName: string | null;
  /** Distinct people who opened it, and total opens. */
  people: number;
  opens: number;
  updatedAt: Date;
};

export type StaffLibrary = {
  categories: (LibraryCategory & { resources: number })[];
  items: StaffLibraryItem[];
  uploadsOn: boolean;
};

export async function staffLibrary(
  ctx: Ctx,
  actor: AccessContext | null,
): Promise<StaffLibrary> {
  await authorize(ctx, actor, MANAGE, "library.manage");
  const [cats, links, rows, counts] = await Promise.all([
    categories(ctx),
    categoryLinks(ctx),
    ctx.db
      .select()
      .from(libraryResources)
      .orderBy(desc(libraryResources.createdAt), asc(libraryResources.title)),
    ctx.db
      .select({
        resourceId: libraryOpens.resourceId,
        people: sql<number>`count(distinct ${libraryOpens.userId})::int`,
        opens: sql<number>`count(*)::int`,
      })
      .from(libraryOpens)
      .groupBy(libraryOpens.resourceId),
  ]);
  const byId = new Map(counts.map((c) => [c.resourceId, c]));
  return {
    categories: cats,
    uploadsOn: evidenceStore().kind !== "none",
    items: rows.map((r) => ({
      ...toItem(r, links.get(r.id) ?? []),
      published: r.published,
      url: r.kind === "document" ? null : r.url,
      fileName: r.fileName,
      people: byId.get(r.id)?.people ?? 0,
      opens: byId.get(r.id)?.opens ?? 0,
      updatedAt: r.updatedAt,
    })),
  };
}

// --- Shared input checks ---------------------------------------------------------

type Details = {
  title: string;
  description: string;
  categoryIds: string[];
};

async function details(
  ctx: Pick<Ctx, "db">,
  input: { title: string; description: string; categoryIds?: string[] },
): Promise<Details> {
  const title = clip(input.title, LIBRARY_TITLE_MAX + 1);
  if (!title) throw new LibraryError("invalid", "Give it a title.");
  if (title.length > LIBRARY_TITLE_MAX)
    throw new LibraryError(
      "invalid",
      `Keep the title to ${LIBRARY_TITLE_MAX} characters.`,
    );
  const description = clip(input.description, LIBRARY_DESCRIPTION_MAX + 1);
  if (description.length > LIBRARY_DESCRIPTION_MAX)
    throw new LibraryError(
      "invalid",
      `Keep the description to ${LIBRARY_DESCRIPTION_MAX} characters.`,
    );
  const categoryIds = [...new Set(input.categoryIds ?? [])];
  if (categoryIds.length > 0) {
    const found = await ctx.db
      .select({ id: libraryCategories.id })
      .from(libraryCategories)
      .where(inArray(libraryCategories.id, categoryIds));
    if (found.length !== categoryIds.length)
      throw new LibraryError(
        "invalid",
        "A category you picked no longer exists. Reload the page and try again.",
      );
  }
  return { title, description, categoryIds };
}

/** Replace an item's categories. */
async function setCategories(
  ctx: Pick<Ctx, "db">,
  resourceId: string,
  categoryIds: string[],
) {
  await ctx.db
    .delete(libraryResourceCategories)
    .where(eq(libraryResourceCategories.resourceId, resourceId));
  if (categoryIds.length > 0)
    await ctx.db
      .insert(libraryResourceCategories)
      .values(categoryIds.map((categoryId) => ({ resourceId, categoryId })));
}

async function added(
  ctx: Ctx,
  actorId: string,
  id: string,
  kind: Row["kind"],
  extra: Record<string, unknown> = {},
) {
  await writeAudit(ctx, {
    action: "library.resource.added",
    actorId,
    entityType: "library_resource",
    entityId: id,
    after: { kind, ...extra },
  });
}

// --- Files -------------------------------------------------------------------------

/** Constraints for a direct client upload (Vercel Blob handleUpload): one allowed file type, 50 MB. */
export async function libraryUploadPolicy(
  ctx: Ctx,
  actor: AccessContext | null,
  pathname: string,
) {
  const a = await authorize(ctx, actor, MANAGE, "library.upload");
  await enforceRateLimit(ctx, RATE_LIMITS.evidenceUpload, a.userId);
  if (evidenceStore().kind === "none")
    throw new LibraryError("invalid", "Uploads aren't available right now.");
  // A staff member's own picture for an item (PNG/JPG, 5 MB).
  const picture = parsePicturePathname(pathname);
  if (picture) {
    return {
      allowedContentTypes: [fileTypeOf(picture)!.mime],
      maximumSizeInBytes: PICTURE_MAX_BYTES,
      addRandomSuffix: false,
      validUntil: ctx.now().getTime() + 15 * 60 * 1000,
    };
  }
  const name = parseLibraryPathname(pathname);
  const type = name ? fileTypeOf(name) : null;
  if (!name) throw new LibraryError("invalid", "Upload path not allowed.");
  if (!type)
    throw new LibraryError(
      "invalid",
      "That type of file can't be added to the library.",
    );
  return {
    allowedContentTypes: [type.mime],
    maximumSizeInBytes: LIBRARY_MAX_BYTES,
    addRandomSuffix: false,
    validUntil: ctx.now().getTime() + 15 * 60 * 1000,
  };
}

/** After the direct upload: check type, size and content, checksum, and add it (live straight away). */
export async function addLibraryFile(
  ctx: Ctx,
  actor: AccessContext | null,
  input: {
    pathname: string;
    title: string;
    description: string;
    categoryIds?: string[];
  },
): Promise<string> {
  const a = await authorize(ctx, actor, MANAGE, "library.addFile");
  const name = parseLibraryPathname(input.pathname);
  const type = name ? fileTypeOf(name) : null;
  if (!name || !type)
    throw new LibraryError("invalid", "Upload path not allowed.");
  const [taken] = await ctx.db
    .select({ id: libraryResources.id })
    .from(libraryResources)
    .where(eq(libraryResources.storageKey, input.pathname));
  if (taken)
    throw new LibraryError("invalid", "That file is already in the library.");
  const store = evidenceStore();
  const reject = async (reason: string, message: string): Promise<never> => {
    await store.remove(input.pathname);
    await writeAudit(ctx, {
      action: "library.file.rejected",
      actorId: a.userId,
      entityType: "library_resource",
      after: { reason },
    });
    throw new LibraryError("invalid", message);
  };
  const d = await details(ctx, {
    ...input,
    title: input.title.trim() || titleFromFileName(name),
  });
  const obj = await store.head(input.pathname);
  if (!obj)
    throw new LibraryError(
      "invalid",
      "The upload didn't finish. Please try again.",
    );
  if (obj.size === 0 || obj.size > LIBRARY_MAX_BYTES)
    return reject("size", "Files can be up to 50 MB.");
  if (obj.contentType !== type.mime)
    return reject("type", `That file doesn't look like a ${type.label} file.`);
  const bytes = await store.read(input.pathname);
  if (!bytes || !signatureMatches(type, bytes))
    return reject(
      "content",
      `That file doesn't look like a ${type.label} file.`,
    );
  const sha256 = sha256Hex(bytes);
  const [row] = await ctx.db
    .insert(libraryResources)
    .values({
      title: d.title,
      description: d.description,
      kind: "document",
      storageKey: input.pathname,
      fileName: name,
      contentType: type.mime,
      sizeBytes: bytes.byteLength,
      sha256,
      published: true,
      createdBy: a.userId,
      updatedBy: a.userId,
    })
    .returning({ id: libraryResources.id });
  await setCategories(ctx, row!.id, d.categoryIds);
  await added(ctx, a.userId, row!.id, "document", {
    bytes: bytes.byteLength,
    sha256,
  });
  return row!.id;
}

// --- Videos ------------------------------------------------------------------------

export type VideoInfo = { title: string | null; thumbnailUrl: string | null };
/** Fetches a video's title and thumbnail (oEmbed). Injected in tests. */
export type VideoInfoFetcher = (ref: VideoRef) => Promise<VideoInfo>;

/** YouTube's and Vimeo's public oEmbed: no key, no personal data sent. 5-second timeout. */
export const oembedInfo: VideoInfoFetcher = async (ref) => {
  const res = await fetch(oembedUrl(ref), {
    signal: AbortSignal.timeout(5000),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`oEmbed ${res.status}`);
  const body = (await res.json()) as {
    title?: unknown;
    thumbnail_url?: unknown;
  };
  return {
    title:
      typeof body.title === "string"
        ? body.title.trim().slice(0, LIBRARY_TITLE_MAX) || null
        : null,
    thumbnailUrl: safeThumbnail(body.thumbnail_url),
  };
};

function videoRef(url: string): VideoRef {
  const ref = parseVideoUrl(url);
  if (!ref)
    throw new LibraryError("invalid", "Paste a YouTube or Vimeo video link.");
  return ref;
}

/** Title and thumbnail for a pasted link; the lookup failing still leaves the form usable. */
async function infoFor(
  ref: VideoRef,
  fetchInfo: VideoInfoFetcher,
): Promise<VideoInfo> {
  let info: VideoInfo = { title: null, thumbnailUrl: null };
  try {
    info = await fetchInfo(ref);
  } catch {
    // Private, removed or unreachable: staff type the title themselves.
  }
  return {
    title: info.title,
    thumbnailUrl:
      safeThumbnail(info.thumbnailUrl) ??
      (ref.provider === "youtube" ? youtubeThumbnail(ref.id) : null),
  };
}

/** "Paste link, auto-fill": the video's title and thumbnail for the Add video form. */
export async function lookupLibraryVideo(
  ctx: Ctx,
  actor: AccessContext | null,
  url: string,
  fetchInfo: VideoInfoFetcher = oembedInfo,
): Promise<VideoInfo & { provider: VideoProvider; url: string }> {
  const a = await authorize(ctx, actor, MANAGE, "library.lookupVideo");
  await enforceRateLimit(ctx, RATE_LIMITS.libraryLookup, a.userId);
  const ref = videoRef(url);
  return {
    ...(await infoFor(ref, fetchInfo)),
    provider: ref.provider,
    url: ref.url,
  };
}

export async function addLibraryVideo(
  ctx: Ctx,
  actor: AccessContext | null,
  input: {
    url: string;
    title: string;
    description: string;
    categoryIds?: string[];
  },
  fetchInfo: VideoInfoFetcher = oembedInfo,
): Promise<string> {
  const a = await authorize(ctx, actor, MANAGE, "library.addVideo");
  const ref = videoRef(input.url);
  const info = await infoFor(ref, fetchInfo);
  const d = await details(ctx, {
    ...input,
    title: input.title.trim() || info.title || "",
  });
  const [row] = await ctx.db
    .insert(libraryResources)
    .values({
      title: d.title,
      description: d.description,
      kind: "video",
      url: ref.url,
      videoProvider: ref.provider,
      videoId: ref.id,
      thumbnailUrl: info.thumbnailUrl,
      published: true,
      createdBy: a.userId,
      updatedBy: a.userId,
    })
    .returning({ id: libraryResources.id });
  await setCategories(ctx, row!.id, d.categoryIds);
  await added(ctx, a.userId, row!.id, "video", { provider: ref.provider });
  return row!.id;
}

// --- Links -------------------------------------------------------------------------

function linkUrl(url: string): string {
  const clean = httpsUrl(clip(url, 2000));
  if (!clean)
    throw new LibraryError(
      "invalid",
      "Enter a web address starting with https://",
    );
  return clean;
}

export async function addLibraryLink(
  ctx: Ctx,
  actor: AccessContext | null,
  input: {
    url: string;
    title: string;
    description: string;
    categoryIds?: string[];
  },
): Promise<string> {
  const a = await authorize(ctx, actor, MANAGE, "library.addLink");
  const url = linkUrl(input.url);
  const d = await details(ctx, input);
  const [row] = await ctx.db
    .insert(libraryResources)
    .values({
      title: d.title,
      description: d.description,
      kind: "link",
      url,
      published: true,
      createdBy: a.userId,
      updatedBy: a.userId,
    })
    .returning({ id: libraryResources.id });
  await setCategories(ctx, row!.id, d.categoryIds);
  await added(ctx, a.userId, row!.id, "link");
  return row!.id;
}

// --- Edit, show/hide, delete --------------------------------------------------------

async function existing(ctx: Pick<Ctx, "db">, id: string): Promise<Row> {
  const [row] = await ctx.db
    .select()
    .from(libraryResources)
    .where(eq(libraryResources.id, id));
  if (!row)
    throw new LibraryError("not_found", "That resource no longer exists.");
  return row;
}

/**
 * Change title, description and category; for links and videos also the
 * address (a new video link refreshes the thumbnail). Replacing a file means
 * deleting it and adding the new one.
 */
export async function updateLibraryResource(
  ctx: Ctx,
  actor: AccessContext | null,
  input: {
    id: string;
    title: string;
    description: string;
    categoryIds?: string[];
    url?: string;
  },
  fetchInfo: VideoInfoFetcher = oembedInfo,
): Promise<void> {
  const a = await authorize(ctx, actor, MANAGE, "library.update");
  const row = await existing(ctx, input.id);
  const d = await details(ctx, input);
  let address: Partial<Row> = {};
  if (row.kind === "link" && input.url !== undefined)
    address = { url: linkUrl(input.url) };
  if (row.kind === "video" && input.url !== undefined) {
    const ref = videoRef(input.url);
    if (ref.url !== row.url) {
      const info = await infoFor(ref, fetchInfo);
      address = {
        url: ref.url,
        videoProvider: ref.provider,
        videoId: ref.id,
        thumbnailUrl: info.thumbnailUrl,
      };
    }
  }
  await ctx.db
    .update(libraryResources)
    .set({
      title: d.title,
      description: d.description,
      ...address,
      updatedBy: a.userId,
    })
    .where(eq(libraryResources.id, row.id));
  await setCategories(ctx, row.id, d.categoryIds);
  await writeAudit(ctx, {
    action: "library.resource.updated",
    actorId: a.userId,
    entityType: "library_resource",
    entityId: row.id,
    after: { addressChanged: Object.keys(address).length > 0 },
  });
}

export async function setLibraryResourceShown(
  ctx: Ctx,
  actor: AccessContext | null,
  id: string,
  shown: boolean,
): Promise<void> {
  const a = await authorize(ctx, actor, MANAGE, "library.show");
  const row = await existing(ctx, id);
  await ctx.db
    .update(libraryResources)
    .set({ published: shown, updatedBy: a.userId })
    .where(eq(libraryResources.id, row.id));
  await writeAudit(ctx, {
    action: shown ? "library.resource.shown" : "library.resource.hidden",
    actorId: a.userId,
    entityType: "library_resource",
    entityId: row.id,
  });
}

/** Deletes the item, its open counts and (for files) the stored file. */
export async function deleteLibraryResource(
  ctx: Ctx,
  actor: AccessContext | null,
  id: string,
): Promise<void> {
  const a = await authorize(ctx, actor, MANAGE, "library.delete");
  const row = await existing(ctx, id);
  await ctx.db.delete(libraryResources).where(eq(libraryResources.id, row.id));
  if (row.storageKey) await evidenceStore().remove(row.storageKey);
  if (row.thumbnailKey) await evidenceStore().remove(row.thumbnailKey);
  await writeAudit(ctx, {
    action: "library.resource.deleted",
    actorId: a.userId,
    entityType: "library_resource",
    entityId: row.id,
    after: { kind: row.kind },
  });
}

// --- Categories -----------------------------------------------------------------------

function categoryName(name: string) {
  const clean = name.trim();
  if (!clean || clean.length > LIBRARY_CATEGORY_MAX)
    throw new LibraryError(
      "invalid",
      `Enter a category name (up to ${LIBRARY_CATEGORY_MAX} characters).`,
    );
  return clean;
}

/** Add (goes to the end) or rename (keeps its place) a category. */
export async function saveLibraryCategory(
  ctx: Ctx,
  actor: AccessContext | null,
  input: { id?: string; name: string },
): Promise<string> {
  const a = await authorize(ctx, actor, MANAGE, "library.saveCategory");
  const name = categoryName(input.name);
  try {
    if (input.id) {
      const [row] = await ctx.db
        .update(libraryCategories)
        .set({ name })
        .where(eq(libraryCategories.id, input.id))
        .returning({ id: libraryCategories.id });
      if (!row) throw new LibraryError("not_found", "Category not found.");
      await writeAudit(ctx, {
        action: "library.category.updated",
        actorId: a.userId,
        entityType: "library_category",
        entityId: row.id,
      });
      return row.id;
    }
    const [last] = await ctx.db
      .select({ max: sql<number | null>`max(${libraryCategories.sortOrder})` })
      .from(libraryCategories);
    const [row] = await ctx.db
      .insert(libraryCategories)
      .values({ name, sortOrder: (last?.max ?? -1) + 1 })
      .returning({ id: libraryCategories.id });
    await writeAudit(ctx, {
      action: "library.category.created",
      actorId: a.userId,
      entityType: "library_category",
      entityId: row!.id,
    });
    return row!.id;
  } catch (e) {
    if (isUniqueViolation(e))
      throw new LibraryError(
        "invalid",
        "A category with that name already exists.",
      );
    throw e;
  }
}

/** Save the category order; `ids` must list every category exactly once. */
export async function reorderLibraryCategories(
  ctx: Ctx,
  actor: AccessContext | null,
  ids: string[],
): Promise<void> {
  const a = await authorize(ctx, actor, MANAGE, "library.reorderCategories");
  const stale = new LibraryError(
    "invalid",
    "The category list changed while you were editing. Reload the page and try again.",
  );
  if (new Set(ids).size !== ids.length) throw stale;
  await ctx.db.transaction(async (tx) => {
    const current = await tx
      .select({ id: libraryCategories.id })
      .from(libraryCategories);
    const known = new Set(current.map((r) => r.id));
    if (current.length !== ids.length || ids.some((id) => !known.has(id)))
      throw stale;
    for (const [index, id] of ids.entries()) {
      await tx
        .update(libraryCategories)
        .set({ sortOrder: index })
        .where(eq(libraryCategories.id, id));
    }
  });
  await writeAudit(ctx, {
    action: "library.categories.reordered",
    actorId: a.userId,
    entityType: "library_category",
    after: { count: ids.length },
  });
}

/** Only an empty category can be deleted (design.md §14, 2026-12-15). */
export async function deleteLibraryCategory(
  ctx: Ctx,
  actor: AccessContext | null,
  id: string,
): Promise<void> {
  const a = await authorize(ctx, actor, MANAGE, "library.deleteCategory");
  const [used] = await ctx.db
    .select({ n: sql<number>`count(*)::int` })
    .from(libraryResourceCategories)
    .where(eq(libraryResourceCategories.categoryId, id));
  if ((used?.n ?? 0) > 0)
    throw new LibraryError(
      "invalid",
      `${used!.n} ${used!.n === 1 ? "resource is" : "resources are"} in this category. Take ${used!.n === 1 ? "it" : "them"} out of it first (Edit on each item).`,
    );
  const [row] = await ctx.db
    .delete(libraryCategories)
    .where(eq(libraryCategories.id, id))
    .returning({ id: libraryCategories.id });
  if (!row) throw new LibraryError("not_found", "Category not found.");
  await writeAudit(ctx, {
    action: "library.category.deleted",
    actorId: a.userId,
    entityType: "library_category",
    entityId: id,
  });
}

// --- Opening ---------------------------------------------------------------------------

export type OpenMode = "view" | "download" | "open";

/** Everyone opens published items; library managers may also open hidden ones (to check them). */
export async function openable(
  ctx: Ctx,
  actor: AccessContext | null,
  id: string,
): Promise<Row> {
  const [row] = await ctx.db
    .select()
    .from(libraryResources)
    .where(eq(libraryResources.id, id));
  if (!row || (!row.published && !canManageLibrary(actor)))
    throw new LibraryError("not_found", "Not found");
  return row;
}

/**
 * Where /library/:id/:mode sends the browser: a 5-minute signed link to the
 * file (download asks the browser to save it; files browsers can't show are
 * always downloaded), or the link's address. Each open is counted.
 */
export async function openLibraryResource(
  ctx: Ctx,
  actor: AccessContext | null,
  id: string,
  mode: OpenMode,
): Promise<string> {
  const a = await reader(ctx, actor, "library.open");
  await enforceRateLimit(ctx, RATE_LIMITS.libraryOpen, rateKey(ctx, a));
  const row = await openable(ctx, a, id);
  if (row.kind === "document" && row.storageKey && mode !== "open") {
    const type =
      fileTypeOf(row.fileName ?? row.storageKey) ??
      fileTypeForMime(row.contentType);
    const download = mode === "download" || !type?.viewable;
    await ctx.db.insert(libraryOpens).values({
      resourceId: row.id,
      userId: a?.userId ?? null,
      kind: download ? "download" : "view",
    });
    return evidenceStore().signedGetUrl(row.storageKey, SIGNED_URL_TTL_MS, {
      download,
    });
  }
  if (row.kind === "link" && row.url && mode === "open") {
    await ctx.db
      .insert(libraryOpens)
      .values({ resourceId: row.id, userId: a?.userId ?? null, kind: "link" });
    return row.url;
  }
  throw new LibraryError("not_found", "Not found");
}

/** Someone pressed play on a library video. */
export async function recordLibraryPlay(
  ctx: Ctx,
  actor: AccessContext | null,
  id: string,
): Promise<void> {
  const a = await reader(ctx, actor, "library.play");
  await enforceRateLimit(ctx, RATE_LIMITS.libraryOpen, rateKey(ctx, a));
  const row = await openable(ctx, a, id);
  if (row.kind !== "video") throw new LibraryError("not_found", "Not found");
  await ctx.db
    .insert(libraryOpens)
    .values({ resourceId: row.id, userId: a?.userId ?? null, kind: "play" });
}
