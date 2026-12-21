import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Tables of the PRACTICE database (ADR-027): a separate Postgres database from
 * the LMS one, reached only through PRACTICE_DATABASE_URL. It holds throw-away
 * learner practice data and nothing else, so these tables are not in
 * packages/db and are not part of the LMS migrations. They have no tenant_id:
 * the database is not the LMS's and has no LMS data to separate.
 *
 * Create or update them with `yarn workspace lms practice:migrate`. The SQL
 * below is idempotent (safe to run again) and must match the table objects.
 */

export const practiceItems = pgTable(
  "practice_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    namespace: text().notNull(),
    collection: text().notNull(),
    itemId: integer().notNull(),
    body: jsonb().$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp({ withTimezone: true })
      .notNull()
      .default(sql`now() + interval '24 hours'`),
  },
  (t) => [index("practice_items_expires_idx").on(t.expiresAt), check("practice_items_item_id_positive", sql`${t.itemId} >= 1`)],
);

export const practiceRateBuckets = pgTable(
  "practice_rate_buckets",
  { key: text().notNull(), windowStart: timestamp({ withTimezone: true }).notNull().defaultNow(), count: integer().notNull().default(0) },
  (t) => [primaryKey({ columns: [t.key] })],
);

export const PRACTICE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS practice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  namespace text NOT NULL,
  collection text NOT NULL,
  item_id integer NOT NULL,
  body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  CONSTRAINT practice_items_namespace_length CHECK (char_length(namespace) BETWEEN 1 AND 64),
  CONSTRAINT practice_items_collection_length CHECK (char_length(collection) BETWEEN 1 AND 64),
  CONSTRAINT practice_items_item_id_positive CHECK (item_id >= 1)
);
CREATE UNIQUE INDEX IF NOT EXISTS practice_items_collection_item_uq ON practice_items (namespace, collection, item_id);
CREATE INDEX IF NOT EXISTS practice_items_expires_idx ON practice_items (expires_at);
CREATE TABLE IF NOT EXISTS practice_rate_buckets (
  key text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  count integer NOT NULL DEFAULT 0
);
`;
