import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, tenantId, tenantKey, updatedAt } from "./columns";
import { qualifications } from "./curriculum";
import { libraryOpenKind, libraryResourceKind } from "./enums";
import { users } from "./people";

/**
 * Digital library (Form 5 4.2.7; design.md §14, 2026-12-15): files, links and
 * YouTube/Vimeo videos for every signed-in learner, grouped by staff-managed
 * categories. Facilitators, SDP admins and super admins manage it.
 */

/** Library categories, in the order learners see them; items without one show under "Other". */
export const libraryCategories = pgTable(
  "library_categories",
  {
    id: id(),
    tenantId: tenantId(),
    name: text().notNull(),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("library_categories_tenant_name_uq").on(
      tenantKey(t.tenantId),
      sql`lower(${t.name})`,
    ),
    check(
      "library_categories_name_length",
      sql`char_length(${t.name}) BETWEEN 1 AND 60`,
    ),
  ],
);

/**
 * One library item. Since 2026-12-15 every signed-in learner sees every
 * published item; `qualification_id` is no longer used for visibility and is
 * nullable (kept for older rows; contract later). `published` is the
 * Show/Hide switch: new items are live on save.
 */
export const libraryResources = pgTable(
  "library_resources",
  {
    id: id(),
    tenantId: tenantId(),
    qualificationId: uuid().references(() => qualifications.id),
    title: text().notNull(),
    description: text(),
    kind: libraryResourceKind().notNull(),
    /** Links: the https URL. Videos: the link staff pasted (normalised). */
    url: text(),
    /** Files: private storage pathname (opened only through /library/:id/…). */
    storageKey: text(),
    fileName: text(),
    contentType: text(),
    sizeBytes: bigint({ mode: "number" }),
    sha256: text(),
    /** Videos: "youtube" or "vimeo", the provider's video id, and its thumbnail. */
    videoProvider: text(),
    videoId: text(),
    thumbnailUrl: text(),
    /**
     * The item's picture (2026-12-15): a 640×360 JPEG in private storage,
     * served through /library/:id/thumbnail. Made automatically (image files,
     * PDF page 1, a preview saved inside Office files, a website's share
     * image) unless `thumbnail_custom` (staff chose their own). Null = the
     * type tile (videos use their provider's picture in `thumbnail_url`).
     */
    thumbnailKey: text(),
    thumbnailCustom: boolean().notNull().default(false),
    /** When a picture was last made or tried (the daily job retries after 7 days). */
    thumbnailCheckedAt: timestamp({ withTimezone: true }),
    sortOrder: integer().notNull().default(0),
    published: boolean().notNull().default(false),
    createdBy: uuid().references(() => users.id),
    updatedBy: uuid().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("library_resources_qualification_idx").on(t.qualificationId),
    check(
      "library_resources_link_is_https",
      sql`${t.kind} <> 'link' OR ${t.url} ~ '^https://'`,
    ),
    check(
      "library_resources_document_has_storage_key",
      sql`${t.kind} <> 'document' OR ${t.storageKey} IS NOT NULL`,
    ),
    // Compared as text: the enum value is added in the same migration.
    check(
      "library_resources_video_fields",
      sql`${t.kind}::text <> 'video' OR (${t.videoProvider} IN ('youtube', 'vimeo') AND ${t.videoId} ~ '^[A-Za-z0-9_-]{1,64}$' AND ${t.url} ~ '^https://')`,
    ),
    check(
      "library_resources_thumbnail_is_https",
      sql`${t.thumbnailUrl} IS NULL OR ${t.thumbnailUrl} ~ '^https://'`,
    ),
  ],
);

/**
 * An item's categories (2026-12-15): an item may be in several, and shows in
 * each one's panel on the Library page; with none it shows under "Other".
 */
export const libraryResourceCategories = pgTable(
  "library_resource_categories",
  {
    tenantId: tenantId(),
    resourceId: uuid()
      .notNull()
      .references(() => libraryResources.id, { onDelete: "cascade" }),
    categoryId: uuid()
      .notNull()
      .references(() => libraryCategories.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.resourceId, t.categoryId] }),
    index("library_resource_categories_category_idx").on(t.categoryId),
  ],
);

/**
 * Each time someone opens a library item (view, download, play, follow a
 * link). Staff see counts only (people and opens), never names. Since
 * 2026-12-16 the library is public: a visitor who isn't signed in is counted
 * with no user (user_id null).
 */
export const libraryOpens = pgTable(
  "library_opens",
  {
    id: id(),
    tenantId: tenantId(),
    resourceId: uuid()
      .notNull()
      .references(() => libraryResources.id, { onDelete: "cascade" }),
    userId: uuid().references(() => users.id),
    kind: libraryOpenKind().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("library_opens_resource_idx").on(t.resourceId),
    index("library_opens_user_idx").on(t.userId),
  ],
);

/**
 * A course's digital book (design.md §14, 2027-01-01): one library item per
 * course, chosen on the course's admin page. Removing the item removes the link.
 */
export const courseBooks = pgTable(
  "course_books",
  {
    id: id(),
    tenantId: tenantId(),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id, { onDelete: "cascade" }),
    resourceId: uuid()
      .notNull()
      .references(() => libraryResources.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("course_books_tenant_qualification_uq").on(
      tenantKey(t.tenantId),
      t.qualificationId,
    ),
    index("course_books_resource_idx").on(t.resourceId),
  ],
);
