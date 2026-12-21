import { createPool, drizzleOn, readDbConfig, type Database, type DbPool } from "db";

/**
 * The practice database (ADR-027): its own Postgres database, reached only
 * through PRACTICE_DATABASE_URL. Deliberately separate from the LMS
 * connection in request.ts, so a practice request can never reach LMS tables, and an
 * outage or flood on the practice side cannot touch the LMS connection pool.
 */

const globalForPractice = globalThis as unknown as { __practicePool?: DbPool; __practiceDb?: Database };

export function practiceDatabaseConfigured(): boolean {
  return Boolean(process.env.PRACTICE_DATABASE_URL);
}

/** A small pool: practice traffic is light and Neon's free plan has a connection cap. */
export function getPracticeDb(): Database {
  if (!globalForPractice.__practiceDb) {
    // Only the practice URL goes in: no other setting is read.
    const config = readDbConfig({ PRACTICE_DATABASE_URL: process.env.PRACTICE_DATABASE_URL }, "PRACTICE_DATABASE_URL");
    globalForPractice.__practicePool = createPool({ ...config, poolMax: 3 });
    globalForPractice.__practiceDb = drizzleOn(globalForPractice.__practicePool);
  }
  return globalForPractice.__practiceDb;
}
