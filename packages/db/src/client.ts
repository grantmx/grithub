import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { type DbConfig, readDbConfig } from "./env";

export type Database = PostgresJsDatabase<typeof schema>;

export type DbHandle = {
  db: Database;
  /** Close all connections (scripts and tests). */
  close: () => Promise<void>;
};

/** A raw connection pool, shareable by several Drizzle instances. */
export type DbPool = {
  sql: postgres.Sql;
  /** Close all connections. */
  close: () => Promise<void>;
};

export function createPool(config: DbConfig = readDbConfig()): DbPool {
  const sql = postgres(config.url, {
    ssl: config.ssl,
    max: config.poolMax,
    // Close idle connections after 4 minutes: a pool lives as long as the
    // server process, and Neon drops connections when its compute suspends
    // (5 idle minutes by default), so a kept-open dead connection would fail
    // the next query. Not shorter: opening a connection to a distant region
    // costs seconds.
    idle_timeout: 240,
    // Keep Postgres NOTICE messages (e.g. from migrations) out of app logs.
    onnotice: () => {},
  });
  return { sql, close: () => sql.end({ timeout: 5 }) };
}

/**
 * A Drizzle instance bound to this module's schema, on an existing pool.
 * Cheap: it holds no connections of its own.
 */
export function drizzleOn(pool: DbPool): Database {
  return drizzle(pool.sql, { schema, casing: "snake_case" });
}

export function createDb(config: DbConfig = readDbConfig()): DbHandle {
  const pool = createPool(config);
  return { db: drizzleOn(pool), close: pool.close };
}
