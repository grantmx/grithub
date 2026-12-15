import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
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
    categoryId: uuid().references(() => libraryCategories.id, {
      onDelete: "set null",
    }),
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
    sortOrder: integer().notNull().default(0),
    published: boolean().notNull().default(false),
    createdBy: uuid().references(() => users.id),
    updatedBy: uuid().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("library_resources_qualification_idx").on(t.qualificationId),
    index("library_resources_category_idx").on(t.categoryId),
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
 * Each time someone opens a library item (view, download, play, follow a
 * link). Staff see counts only (people and opens), never names.
 */
export const libraryOpens = pgTable(
  "library_opens",
  {
    id: id(),
    tenantId: tenantId(),
    resourceId: uuid()
      .notNull()
      .references(() => libraryResources.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    kind: libraryOpenKind().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("library_opens_resource_idx").on(t.resourceId),
    index("library_opens_user_idx").on(t.userId),
  ],
);
