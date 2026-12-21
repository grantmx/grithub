import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createdAt, id, tenantId, tenantKey } from "./columns";

/**
 * Practice endpoint (ADR-027): items that learners on the HTML Programmer
 * programme POST to `/api/practice/<name>` from pages they build themselves.
 * This is throw-away practice data and holds no LMS or personal data: learners
 * are told never to post real personal data. Each item expires after 24 hours
 * (`expires_at`), a collection keeps at most 100 items, and the daily purge
 * cron deletes the expired rows.
 *
 * `namespace` is the learner's own made-up key (or "public"), so two learners
 * can both use a collection called "orders". `item_id` counts up from 1 inside
 * one collection; the server picks it under an advisory lock.
 */
export const practiceItems = pgTable(
  "practice_items",
  {
    id: id(),
    tenantId: tenantId(),
    namespace: text().notNull(),
    collection: text().notNull(),
    itemId: integer().notNull(),
    body: jsonb().$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
    expiresAt: timestamp({ withTimezone: true })
      .notNull()
      .default(sql`now() + interval '24 hours'`),
  },
  (t) => [
    uniqueIndex("practice_items_tenant_collection_item_uq").on(
      tenantKey(t.tenantId),
      t.namespace,
      t.collection,
      t.itemId,
    ),
    index("practice_items_expires_idx").on(t.expiresAt),
    check(
      "practice_items_namespace_length",
      sql`char_length(${t.namespace}) BETWEEN 1 AND 64`,
    ),
    check(
      "practice_items_collection_length",
      sql`char_length(${t.collection}) BETWEEN 1 AND 64`,
    ),
    check("practice_items_item_id_positive", sql`${t.itemId} >= 1`),
  ],
);
