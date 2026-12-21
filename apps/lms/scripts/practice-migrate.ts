// Create (or update) the tables in the PRACTICE database (ADR-027). One-off, and
// safe to run again: the SQL is idempotent. It never touches DATABASE_URL.
//
// Usage:
//   PRACTICE_DATABASE_URL=<url of the practice database> yarn workspace lms practice:migrate
import { createPool, readDbConfig } from "db";
import { PRACTICE_SCHEMA_SQL } from "@/lib/server/practiceSchema";

async function main() {
  const config = readDbConfig({ PRACTICE_DATABASE_URL: process.env.PRACTICE_DATABASE_URL }, "PRACTICE_DATABASE_URL");
  const pool = createPool({ ...config, poolMax: 1 });
  try {
    await pool.sql.unsafe(PRACTICE_SCHEMA_SQL);
    console.log("Practice database is up to date.");
  } finally {
    await pool.close();
  }
}

main().catch((e: unknown) => {
  console.error("Practice migration failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
