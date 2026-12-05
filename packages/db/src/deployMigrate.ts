import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { type DbConfig, readDbConfig } from "./env";
import { applyGrants } from "./grants";
import { MIGRATIONS_FOLDER, runMigrations } from "./migrate";

/**
 * Database migrations in the Vercel build (docs/lms/decisions.md ADR-021,
 * packages/db/README.md "Migrations on deploy"):
 *
 * - Preview builds are the dry run: they copy production into a temporary
 *   Neon branch, apply the pending migrations (and grants) there, list them
 *   and delete the branch. A failing migration fails the preview build.
 * - Production builds (a merge to main is the approval) apply the same
 *   migrations to production before `next build`, under an advisory lock.
 *   A failure stops the deploy, so the previous version keeps serving.
 * - Anything else (local builds, development) does nothing.
 *
 * Output is migration names, counts and timings only: never a URL, host,
 * user or password.
 */

type Journal = { entries: { idx: number; when: number; tag: string }[] };

export type PendingMigration = { tag: string; when: number };

export function journal(): PendingMigration[] {
  const raw = readFileSync(`${MIGRATIONS_FOLDER}/meta/_journal.json`, "utf8");
  return (JSON.parse(raw) as Journal).entries
    .sort((a, b) => a.idx - b.idx)
    .map((e) => ({ tag: e.tag, when: e.when }));
}

/**
 * Migrations the database hasn't run. Drizzle records each applied migration's
 * journal time in drizzle.__drizzle_migrations.created_at and runs every
 * journal entry newer than the latest one, so this mirrors its rule.
 */
export async function pendingMigrations(
  config: Pick<DbConfig, "url" | "ssl">,
): Promise<PendingMigration[]> {
  const sql = postgres(config.url, { ssl: config.ssl, max: 1, onnotice: () => {} });
  try {
    const [table] = await sql<{ exists: boolean }[]>`
      SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS exists`;
    if (!table?.exists) return journal();
    const [row] = await sql<{ last: string | null }[]>`
      SELECT max(created_at)::text AS last FROM drizzle.__drizzle_migrations`;
    const last = row?.last ? Number(row.last) : -1;
    return journal().filter((m) => m.when > last);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Same lock key in every deploy, so two production builds can't migrate at once. */
const LOCK_KEY = 7_302_026;

async function withLock<T>(
  config: Pick<DbConfig, "url" | "ssl">,
  fn: () => Promise<T>,
): Promise<T> {
  const sql = postgres(config.url, { ssl: config.ssl, max: 1, onnotice: () => {} });
  try {
    await sql`SELECT pg_advisory_lock(${LOCK_KEY})`;
    return await fn();
  } finally {
    await sql`SELECT pg_advisory_unlock(${LOCK_KEY})`.catch(() => {});
    await sql.end({ timeout: 5 });
  }
}

// ---------------------------------------------------------------------------
// Neon branches (REST API v2) for the preview dry run
// ---------------------------------------------------------------------------

const NEON_API = "https://console.neon.tech/api/v2";

type Fetch = typeof fetch;

export type NeonBranch = { id: string; url: string };

async function neon<T>(
  f: Fetch,
  key: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await f(`${NEON_API}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!res.ok) {
    // Status only: Neon error bodies can echo request details.
    throw new Error(`Neon API ${init.method ?? "GET"} ${path.split("?")[0]} failed (HTTP ${res.status}).`);
  }
  return (await res.json()) as T;
}

/** Copy the project's default (production) branch and get an owner connection URL for it. */
export async function createCheckBranch(
  f: Fetch,
  env: { key: string; projectId: string; name: string; database?: string },
): Promise<NeonBranch> {
  const p = encodeURIComponent(env.projectId);
  const { branches } = await neon<{ branches: { id: string; default?: boolean; primary?: boolean }[] }>(
    f,
    env.key,
    `/projects/${p}/branches`,
  );
  const parent = branches.find((b) => b.default ?? b.primary);
  if (!parent) throw new Error("Neon project has no default branch.");
  const created = await neon<{
    branch: { id: string };
    databases?: { name: string; owner_name: string }[];
  }>(f, env.key, `/projects/${p}/branches`, {
    method: "POST",
    body: {
      branch: { name: env.name, parent_id: parent.id },
      endpoints: [{ type: "read_write" }],
    },
  });
  const branchId = created.branch.id;
  try {
    const dbs = created.databases ?? [];
    const db = dbs.find((d) => d.name === (env.database ?? "neondb")) ?? dbs[0];
    if (!db) throw new Error("Neon branch has no database.");
    const q = new URLSearchParams({
      branch_id: branchId,
      database_name: db.name,
      role_name: db.owner_name,
    });
    const { uri } = await neon<{ uri: string }>(f, env.key, `/projects/${p}/connection_uri?${q}`);
    return { id: branchId, url: uri };
  } catch (e) {
    await deleteCheckBranch(f, env, branchId).catch(() => {});
    throw e;
  }
}

export async function deleteCheckBranch(
  f: Fetch,
  env: { key: string; projectId: string },
  branchId: string,
): Promise<void> {
  // The branch can be busy for a moment after use (its compute is stopping).
  for (let attempt = 0; ; attempt++) {
    try {
      await neon(f, env.key, `/projects/${encodeURIComponent(env.projectId)}/branches/${encodeURIComponent(branchId)}`, {
        method: "DELETE",
      });
      return;
    } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
}

/** A new branch's compute takes a few seconds to accept connections. */
async function waitForDb(config: Pick<DbConfig, "url" | "ssl">, ms = 90_000) {
  const until = Date.now() + ms;
  for (;;) {
    const sql = postgres(config.url, { ssl: config.ssl, max: 1, connect_timeout: 10, onnotice: () => {} });
    try {
      await sql`SELECT 1`;
      return;
    } catch (e) {
      if (Date.now() > until) throw e;
      await new Promise((r) => setTimeout(r, 3000));
    } finally {
      await sql.end({ timeout: 5 }).catch(() => {});
    }
  }
}

// ---------------------------------------------------------------------------
// The build step
// ---------------------------------------------------------------------------

export type DeployDeps = {
  env: Record<string, string | undefined>;
  log: (line: string) => void;
  fetch: Fetch;
  pending: (c: DbConfig) => Promise<PendingMigration[]>;
  migrate: (c: DbConfig) => Promise<void>;
  grants: (c: DbConfig) => Promise<void>;
  lock: <T>(c: DbConfig, fn: () => Promise<T>) => Promise<T>;
  waitForDb: (c: DbConfig) => Promise<void>;
};

const defaultDeps: DeployDeps = {
  env: process.env,
  log: (line) => console.log(line),
  fetch: (...args) => fetch(...args),
  pending: pendingMigrations,
  migrate: (c) => runMigrations(c),
  grants: (c) => applyGrants(c.url, c.ssl),
  lock: withLock,
  waitForDb: (c) => waitForDb(c),
};

const names = (list: PendingMigration[]) =>
  list.length ? list.map((m) => `  - ${m.tag}`).join("\n") : "  (none)";

async function applyAll(
  d: DeployDeps,
  config: DbConfig,
  label: string,
): Promise<number> {
  const pending = await d.pending(config);
  d.log(`Migrations: ${pending.length} pending on ${label}\n${names(pending)}`);
  if (pending.length === 0) return 0;
  const started = Date.now();
  await d.migrate(config);
  await d.grants(config);
  const left = await d.pending(config);
  if (left.length) throw new Error(`${left.length} migration(s) still pending after migrating ${label}.`);
  d.log(`Migrations: applied ${pending.length} on ${label} (and lms_app grants) in ${Date.now() - started} ms.`);
  return pending.length;
}

export async function deployMigrate(partial: Partial<DeployDeps> = {}): Promise<void> {
  const d: DeployDeps = { ...defaultDeps, ...partial };
  const target = d.env.VERCEL_ENV;

  if (target === "production") {
    if (!d.env.MIGRATION_DATABASE_URL) {
      throw new Error(
        "MIGRATION_DATABASE_URL is not set for Production. It is the table owner's connection string (not lms_app); see packages/db/README.md.",
      );
    }
    const config = readDbConfig(d.env, "MIGRATION_DATABASE_URL");
    await d.lock(config, () => applyAll(d, config, "production"));
    return;
  }

  if (target === "preview") {
    const key = d.env.NEON_API_KEY;
    const projectId = d.env.NEON_PROJECT_ID;
    if (!key || !projectId) {
      d.log("Migrations: dry run skipped (NEON_API_KEY or NEON_PROJECT_ID not set for Preview).");
      return;
    }
    const sha = (d.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 8);
    const name = `migrate-check-${sha}-${Date.now().toString(36)}`;
    const neonEnv = { key, projectId, name, database: d.env.NEON_DATABASE_NAME };
    d.log(`Migrations: dry run on a temporary copy of production (${name}).`);
    const branch = await createCheckBranch(d.fetch, neonEnv);
    try {
      const config: DbConfig = { url: branch.url, ssl: "require", poolMax: 1 };
      await d.waitForDb(config);
      await applyAll(d, config, "the production copy");
    } finally {
      await deleteCheckBranch(d.fetch, neonEnv, branch.id);
      d.log(`Migrations: temporary copy ${name} deleted.`);
    }
    return;
  }

  d.log(`Migrations: nothing to do (VERCEL_ENV=${target ?? "unset"}; only Vercel preview and production builds migrate).`);
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  deployMigrate().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    // Never print a connection string, even inside a driver error.
    console.error("Migrations failed:", message.replace(/postgres(ql)?:\/\/\S+/gi, "<connection string>"));
    process.exit(1);
  });
}
