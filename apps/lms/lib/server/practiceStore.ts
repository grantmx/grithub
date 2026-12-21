import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
import type { Database } from "db";
import { hmacHex } from "./crypto";
import { practiceItems } from "./practiceSchema";
import { PRACTICE_LIMITS, type PracticeConfig } from "@/lib/practice/config";
import type { LimitResult, PracticeItem, PracticeStore } from "@/lib/practice/handler";

/**
 * Postgres side of the practice endpoint (ADR-027). It runs on the separate
 * PRACTICE database (practiceDb.ts) and touches only `practice_items` and
 * `practice_rate_buckets`: nothing of the LMS is reachable from here. The
 * caller passes a database getter, so a switched-off endpoint never opens a
 * connection.
 */

const toItem = (row: { itemId: number; body: Record<string, unknown> }): PracticeItem => ({
  id: row.itemId,
  ...row.body,
});

export function createPracticeStore(dbFn: () => Database): PracticeStore {
  return {
    async add(namespace, collection, body) {
      const db = dbFn();
      return db.transaction(async (tx) => {
        // One writer at a time per collection, so ids never repeat.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`practice/${namespace}/${collection}`}, 0))`,
        );
        const live = await tx.execute<{ n: string }>(
          sql`select count(*) as n from ${practiceItems} where ${practiceItems.expiresAt} > now()`,
        );
        if (Number(live[0]?.n ?? 0) >= PRACTICE_LIMITS.maxRows) return { ok: false as const, reason: "full" as const };

        const mine = and(eq(practiceItems.namespace, namespace), eq(practiceItems.collection, collection));
        // Expired rows of this collection go first, so they never count towards the 100.
        await tx.delete(practiceItems).where(and(mine, lte(practiceItems.expiresAt, sql`now()`)));
        const top = await tx.execute<{ next: number }>(
          sql`select coalesce(max(${practiceItems.itemId}), 0) + 1 as next from ${practiceItems}
              where ${practiceItems.namespace} = ${namespace} and ${practiceItems.collection} = ${collection}`,
        );
        const next = Number(top[0]?.next ?? 1);
        await tx.insert(practiceItems).values({ namespace, collection, itemId: next, body });
        // Keep the newest 100: drop the oldest.
        await tx
          .delete(practiceItems)
          .where(and(mine, lte(practiceItems.itemId, next - PRACTICE_LIMITS.maxItems)));
        return { ok: true as const, item: toItem({ itemId: next, body }) };
      });
    },

    async list(namespace, collection) {
      const rows = await dbFn()
        .select({ itemId: practiceItems.itemId, body: practiceItems.body })
        .from(practiceItems)
        .where(
          and(
            eq(practiceItems.namespace, namespace),
            eq(practiceItems.collection, collection),
            gt(practiceItems.expiresAt, sql`now()`),
          ),
        )
        .orderBy(asc(practiceItems.itemId))
        .limit(PRACTICE_LIMITS.maxItems);
      return rows.map(toItem);
    },

    async get(namespace, collection, id) {
      const [row] = await dbFn()
        .select({ itemId: practiceItems.itemId, body: practiceItems.body })
        .from(practiceItems)
        .where(
          and(
            eq(practiceItems.namespace, namespace),
            eq(practiceItems.collection, collection),
            eq(practiceItems.itemId, id),
            gt(practiceItems.expiresAt, sql`now()`),
          ),
        )
        .limit(1);
      return row ? toItem(row) : null;
    },
  };
}

const WINDOW_SECONDS = 60;

/**
 * Fixed one-minute window per client IP, in `practice_rate_buckets` so the
 * limit holds across serverless instances. The IP is hashed with the practice
 * key, never stored raw.
 */
export function createPracticeLimiter(dbFn: () => Database, config: PracticeConfig) {
  return async (ip: string | null): Promise<LimitResult> => {
    const key = hmacHex(config.ipSecret, ip ?? "unknown");
    const rows = await dbFn().execute<{ count: number; window_start: Date | string }>(sql`
      INSERT INTO practice_rate_buckets AS b (key, window_start, count)
      VALUES (${key}, now(), 1)
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN b.window_start < now() - make_interval(secs => ${WINDOW_SECONDS})
                     THEN 1 ELSE b.count + 1 END,
        window_start = CASE WHEN b.window_start < now() - make_interval(secs => ${WINDOW_SECONDS})
                     THEN now() ELSE b.window_start END
      RETURNING count, window_start
    `);
    const row = rows[0];
    const count = Number(row?.count ?? 1);
    const start = row ? new Date(row.window_start).getTime() : Date.now();
    const retryAfterSeconds = Math.max(1, Math.ceil((start + WINDOW_SECONDS * 1000 - Date.now()) / 1000));
    return { allowed: count <= config.ratePerMinute, retryAfterSeconds };
  };
}

/** Daily clean-up: expired items and rate-limit rows older than an hour. */
export async function purgePractice(db: Database): Promise<{ items: number; buckets: number }> {
  const items = await db.delete(practiceItems).where(lte(practiceItems.expiresAt, sql`now()`)).returning({ id: practiceItems.id });
  const buckets = await db.execute<{ key: string }>(sql`
    DELETE FROM practice_rate_buckets WHERE window_start < now() - interval '1 hour' RETURNING key
  `);
  return { items: items.length, buckets: buckets.length };
}
