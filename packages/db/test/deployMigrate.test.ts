import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { describe, expect, it } from "vitest";
import {
  type DeployDeps,
  deployMigrate,
  journal,
  pendingMigrations,
} from "../src/deployMigrate";
import { readDbConfig } from "../src/env";
import { runMigrations } from "../src/migrate";

const SECRET_URL = "postgresql://owner:s3cret-pass@branch-host.example/neondb";

function stubs(over: Partial<DeployDeps> = {}) {
  const lines: string[] = [];
  const calls: string[] = [];
  let pendingLeft = 2;
  const deps: Partial<DeployDeps> = {
    log: (l) => lines.push(l),
    pending: async () =>
      pendingLeft
        ? [
            { tag: "0029_a", when: 1 },
            { tag: "0030_b", when: 2 },
          ].slice(0, pendingLeft)
        : [],
    migrate: async () => {
      calls.push("migrate");
      pendingLeft = 0;
    },
    grants: async () => {
      calls.push("grants");
    },
    lock: async (_c, fn) => {
      calls.push("lock");
      return fn();
    },
    waitForDb: async () => {
      calls.push("wait");
    },
    ...over,
  };
  return { deps, lines, calls };
}

/** A fake Neon API: lists one default branch, creates and deletes branches. */
function fakeNeon() {
  const requests: string[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    requests.push(`${method} ${url.replace("https://console.neon.tech/api/v2", "")}`);
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { status: 200 });
    if (method === "GET" && url.endsWith("/branches"))
      return json({ branches: [{ id: "br-main", default: true }, { id: "br-dev" }] });
    if (method === "POST")
      return json({
        branch: { id: "br-check" },
        databases: [{ name: "neondb", owner_name: "neondb_owner" }],
      });
    if (url.includes("/connection_uri")) return json({ uri: SECRET_URL });
    if (method === "DELETE") return json({});
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  return { f, requests };
}

describe("deployMigrate: mode by VERCEL_ENV", () => {
  it("does nothing outside Vercel preview and production", async () => {
    const { deps, lines, calls } = stubs({ env: {} });
    await deployMigrate(deps);
    expect(calls).toEqual([]);
    expect(lines.join("\n")).toContain("nothing to do");
  });

  it("refuses a production build without the owner connection string", async () => {
    const { deps, calls } = stubs({ env: { VERCEL_ENV: "production" } });
    await expect(deployMigrate(deps)).rejects.toThrow("MIGRATION_DATABASE_URL");
    expect(calls).toEqual([]);
  });

  it("production: lists, migrates and grants under the lock, and never logs the URL", async () => {
    const { deps, lines, calls } = stubs({
      env: { VERCEL_ENV: "production", MIGRATION_DATABASE_URL: SECRET_URL },
    });
    await deployMigrate(deps);
    expect(calls).toEqual(["lock", "migrate", "grants"]);
    const out = lines.join("\n");
    expect(out).toContain("0030_b");
    expect(out).toContain("applied 2");
    expect(out).not.toMatch(/s3cret|branch-host|postgresql:/);
  });

  it("production with nothing pending changes nothing", async () => {
    const { deps, calls } = stubs({
      env: { VERCEL_ENV: "production", MIGRATION_DATABASE_URL: SECRET_URL },
      pending: async () => [],
    });
    await deployMigrate(deps);
    expect(calls).toEqual(["lock"]);
  });

  it("preview without Neon settings skips the dry run instead of failing the build", async () => {
    const { deps, lines, calls } = stubs({ env: { VERCEL_ENV: "preview" } });
    await deployMigrate(deps);
    expect(calls).toEqual([]);
    expect(lines.join("\n")).toContain("dry run skipped");
  });

  it("preview: copies production into a branch, migrates it, then deletes it", async () => {
    const neon = fakeNeon();
    const { deps, lines, calls } = stubs({
      env: { VERCEL_ENV: "preview", NEON_API_KEY: "k", NEON_PROJECT_ID: "p1", VERCEL_GIT_COMMIT_SHA: "abcdef1234" },
      fetch: neon.f,
    });
    await deployMigrate(deps);
    expect(calls).toEqual(["wait", "migrate", "grants"]);
    expect(neon.requests[0]).toBe("GET /projects/p1/branches");
    expect(neon.requests[1]).toBe("POST /projects/p1/branches");
    expect(neon.requests.at(-1)).toBe("DELETE /projects/p1/branches/br-check");
    const out = lines.join("\n");
    expect(out).toContain("migrate-check-abcdef12");
    expect(out).not.toMatch(/s3cret|branch-host|postgresql:/);
  });

  it("preview: deletes the branch even when a migration fails, and fails the build", async () => {
    const neon = fakeNeon();
    const { deps } = stubs({
      env: { VERCEL_ENV: "preview", NEON_API_KEY: "k", NEON_PROJECT_ID: "p1" },
      fetch: neon.f,
      migrate: async () => {
        throw new Error("column does not exist");
      },
    });
    await expect(deployMigrate(deps)).rejects.toThrow("column does not exist");
    expect(neon.requests.at(-1)).toBe("DELETE /projects/p1/branches/br-check");
  });
});

describe("pendingMigrations against a real database", () => {
  it("lists every migration on an empty database and none once migrated", async () => {
    const admin = readDbConfig(process.env, "TEST_DATABASE_URL");
    const name = `lms_test_${randomBytes(6).toString("hex")}`;
    const adminSql = postgres(admin.url, { ssl: admin.ssl, max: 1, onnotice: () => {} });
    await adminSql.unsafe(`CREATE DATABASE "${name}"`);
    const url = new URL(admin.url);
    url.pathname = `/${name}`;
    const config = { ...admin, url: url.toString(), poolMax: 1 };
    try {
      const before = await pendingMigrations(config);
      expect(before.map((m) => m.tag)).toEqual(journal().map((m) => m.tag));
      expect(before.length).toBeGreaterThan(0);
      await runMigrations(config);
      expect(await pendingMigrations(config)).toEqual([]);
    } finally {
      await adminSql.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      await adminSql.end({ timeout: 5 });
    }
  });
});
