import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { createDb, type Database } from "./client";
import { readDbConfig, type DbConfig } from "./env";
import { runMigrations } from "./migrate";
import * as schema from "./schema";

// Test-only utilities (exported as "db/testing"). Never import from app code.

export type TestDb = {
  db: Database;
  config: DbConfig;
  /** Raw SQL client for statements Drizzle's types would reject (e.g. invalid enums). */
  sql: postgres.Sql;
  teardown: () => Promise<void>;
};

/**
 * Create a fresh, fully migrated database for one test file and drop it after.
 * Needs TEST_DATABASE_URL pointing at a local or disposable Postgres server.
 */
export async function createTestDb(): Promise<TestDb> {
  const admin = readDbConfig(process.env, "TEST_DATABASE_URL");
  const name = `lms_test_${randomBytes(6).toString("hex")}`;
  const adminSql = postgres(admin.url, {
    ssl: admin.ssl,
    max: 1,
    onnotice: () => {},
  });
  await adminSql.unsafe(`CREATE DATABASE "${name}"`);

  const url = new URL(admin.url);
  url.pathname = `/${name}`;
  const config: DbConfig = { ...admin, url: url.toString(), poolMax: 2 };

  await runMigrations(config);
  const { db, close } = createDb(config);
  const sql = postgres(config.url, {
    ssl: config.ssl,
    max: 1,
    onnotice: () => {},
  });

  return {
    db,
    config,
    sql,
    teardown: async () => {
      await close();
      await sql.end({ timeout: 5 });
      await adminSql.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      await adminSql.end({ timeout: 5 });
    },
  };
}

// ---------------------------------------------------------------------------
// Content approval (ADR-019) for fixtures: content reaches learners only after
// an assessor and then a different moderator approve it. Fixtures that need
// live content record those approvals with fake reviewers, never a bypass.
// ---------------------------------------------------------------------------

export type ApprovalTargetRef = {
  type: "question_version" | "content_item" | "practical_brief";
  id: string;
  version: number;
};

export type Reviewers = { assessorId: string; moderatorId: string };

const reviewerCache = new WeakMap<Database, Promise<Reviewers>>();

/** A fake active assessor and moderator (created once per database handle). */
export function testReviewers(db: Database): Promise<Reviewers> {
  let cached = reviewerCache.get(db);
  if (!cached) {
    cached = createReviewers(db);
    reviewerCache.set(db, cached);
  }
  return cached;
}

async function createReviewers(db: Database): Promise<Reviewers> {
  const tag = randomBytes(5).toString("hex");
  const [q] = await db
    .insert(schema.qualifications)
    .values({ curriculumCode: `REVIEW-${tag}`, title: "Reviewer fixture (fake)", nqfLevel: 4 })
    .returning({ id: schema.qualifications.id });
  const [c] = await db
    .insert(schema.cohorts)
    .values({ qualificationId: q!.id, name: `Reviewers ${tag}`, startsOn: "2030-01-01", endsOn: "2030-12-31" })
    .returning({ id: schema.cohorts.id });
  const [a, m] = await db
    .insert(schema.users)
    .values([
      { displayName: "Fixture Assessor (fake)", email: `assessor-${tag}@example.invalid`, status: "active" },
      { displayName: "Fixture Moderator (fake)", email: `moderator-${tag}@example.invalid`, status: "active" },
    ])
    .returning({ id: schema.users.id });
  await db.insert(schema.roleGrants).values([
    { userId: a!.id, role: "assessor", cohortId: c!.id },
    { userId: m!.id, role: "moderator", cohortId: c!.id },
  ]);
  return { assessorId: a!.id, moderatorId: m!.id };
}

/** Record assessor then moderator approval of one target version. */
export async function approveForTest(
  db: Database,
  target: ApprovalTargetRef,
  reviewers?: Reviewers,
): Promise<void> {
  const r = reviewers ?? (await testReviewers(db));
  const base = { targetType: target.type, targetId: target.id, targetVersion: target.version, outcome: "approved" as const };
  await db.insert(schema.contentApprovals).values({ ...base, stage: "assessor", reviewerId: r.assessorId });
  await db.insert(schema.contentApprovals).values({ ...base, stage: "moderator", reviewerId: r.moderatorId });
}
