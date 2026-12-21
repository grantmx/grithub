import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PRACTICE_LIMITS, type PracticeConfig } from "@/lib/practice/config";
import { handlePractice } from "@/lib/practice/handler";
import { PRACTICE_SCHEMA_SQL, practiceItems } from "@/lib/server/practiceSchema";
import {
  createPracticeLimiter,
  createPracticeStore,
  purgePractice,
} from "@/lib/server/practiceStore";
import { createTestDb, type TestDb } from "./helpers";

// The real Postgres store, on a throw-away test database (see test/helpers.ts).
// Production uses a SEPARATE practice database; here a fresh database stands in
// for it, with only the practice schema applied on top of the LMS migrations.

let t: TestDb;
let lmsHadPracticeTables = true;
beforeAll(async () => {
  t = await createTestDb();
  const before = await t.sql`select count(*)::int as n from information_schema.tables where table_name in ('practice_items', 'practice_rate_buckets')`;
  lmsHadPracticeTables = before[0]!.n > 0;
  await t.sql.unsafe(PRACTICE_SCHEMA_SQL);
});
afterAll(async () => {
  await t?.teardown();
});

const getDb = () => t.db;
const store = () => createPracticeStore(getDb);
const config = (over: Partial<PracticeConfig> = {}): PracticeConfig => ({
  enabled: true,
  ratePerMinute: 60,
  ipSecret: "test-only",
  ...over,
});
let n = 0;
const fresh = () => `c${++n}`;

describe("practice store (Postgres)", () => {
  it("numbers items 1, 2, 3 in a collection, and keeps spaces and collections apart", async () => {
    const s = store();
    const c = fresh();
    expect((await s.add("sam", c, { a: 1 }))).toEqual({ ok: true, item: { id: 1, a: 1 } });
    expect((await s.add("sam", c, { a: 2 }))).toEqual({ ok: true, item: { id: 2, a: 2 } });
    expect((await s.add("pat", c, { a: 3 }))).toEqual({ ok: true, item: { id: 1, a: 3 } });
    expect((await s.add("sam", `${c}b`, { a: 4 }))).toEqual({ ok: true, item: { id: 1, a: 4 } });
    expect(await s.list("sam", c)).toEqual([{ id: 1, a: 1 }, { id: 2, a: 2 }]);
    expect(await s.get("sam", c, 2)).toEqual({ id: 2, a: 2 });
    expect(await s.get("sam", c, 3)).toBeNull();
    expect(await s.get("pat", c, 2)).toBeNull();
    expect(await s.list("nobody", c)).toEqual([]);
  });

  it("keeps nested JSON, numbers, booleans and null as sent", async () => {
    const s = store();
    const c = fresh();
    const body = { name: "Sam", tags: ["a", "b"], deep: { ok: true, n: 1.5, none: null }, __proto__x: 1 };
    await s.add("sam", c, body);
    expect(await s.list("sam", c)).toEqual([{ id: 1, ...body }]);
  });

  it("keeps at most 100 items and drops the oldest; ids keep counting up", async () => {
    const s = store();
    const c = fresh();
    for (let i = 1; i <= 105; i++) await s.add("sam", c, { i });
    const list = await s.list("sam", c);
    expect(list).toHaveLength(PRACTICE_LIMITS.maxItems);
    expect(list[0]).toEqual({ id: 6, i: 6 });
    expect(list.at(-1)).toEqual({ id: 105, i: 105 });
    expect(await s.get("sam", c, 5)).toBeNull();
    const row = await t.sql`select count(*)::int as n from practice_items where namespace = 'sam' and collection = ${c}`;
    expect(row[0]!.n).toBe(100);
  });

  it("never repeats an id when two saves arrive at once", async () => {
    const s = store();
    const c = fresh();
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => s.add("race", c, { i })));
    const ids = results.map((r) => (r.ok ? r.item.id : -1)).sort((a, b) => a - b);
    expect(ids).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });

  it("expires items after 24 hours: hidden at once, deleted by the next save and by the purge", async () => {
    const s = store();
    const c = fresh();
    const fresher = fresh();
    await s.add("sam", c, { old: true });
    await s.add("sam", fresher, { old: true });
    const [row] = await t.sql`select expires_at, created_at from practice_items where collection = ${c}`;
    const hours = (new Date(row!.expires_at).getTime() - new Date(row!.created_at).getTime()) / 3_600_000;
    expect(hours).toBeCloseTo(PRACTICE_LIMITS.ttlHours, 1);

    await t.sql`update practice_items set expires_at = now() - interval '1 minute' where collection in (${c}, ${fresher})`;
    expect(await s.list("sam", c)).toEqual([]);
    expect(await s.get("sam", c, 1)).toBeNull();

    // A new save in the same collection clears its expired rows first and starts again at 1.
    expect(await s.add("sam", c, { fresh: true })).toEqual({ ok: true, item: { id: 1, fresh: true } });
    // The other collection is only cleared by the purge.
    const purged = await purgePractice(t.db);
    expect(purged.items).toBeGreaterThanOrEqual(1);
    const left = await t.sql`select count(*)::int as n from practice_items where collection = ${fresher}`;
    expect(left[0]!.n).toBe(0);
  });

  it("refuses new items when the whole practice table is full, and recovers when rows expire", async () => {
    const s = store();
    const c = fresh();
    await t.sql`
      insert into practice_items (namespace, collection, item_id, body)
      select 'fill', 'fill-' || (g / 100), (g % 100) + 1, '{}'::jsonb
      from generate_series(0, ${PRACTICE_LIMITS.maxRows} - 1) g`;
    expect(await s.add("sam", c, { a: 1 })).toEqual({ ok: false, reason: "full" });
    await t.sql`update practice_items set expires_at = now() - interval '1 minute' where namespace = 'fill'`;
    expect((await s.add("sam", c, { a: 1 })).ok).toBe(true);
    await purgePractice(t.db);
  });

  it("rejects bad rows in the database itself (item id and name lengths)", async () => {
    await expect(t.db.insert(practiceItems).values({ namespace: "", collection: "x", itemId: 1, body: {} })).rejects.toThrow();
    await expect(t.db.insert(practiceItems).values({ namespace: "x", collection: "x".repeat(65), itemId: 1, body: {} })).rejects.toThrow();
    await expect(t.db.insert(practiceItems).values({ namespace: "x", collection: "x", itemId: 0, body: {} })).rejects.toThrow();
  });
});

describe("practice rate limit (Postgres)", () => {
  it("allows the limit, then refuses, and counts each address on its own", async () => {
    const limit = createPracticeLimiter(getDb, config({ ratePerMinute: 3 }));
    for (let i = 0; i < 3; i++) expect((await limit("203.0.113.1")).allowed).toBe(true);
    const over = await limit("203.0.113.1");
    expect(over.allowed).toBe(false);
    expect(over.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(over.retryAfterSeconds).toBeLessThanOrEqual(60);
    expect((await limit("203.0.113.2")).allowed).toBe(true);
    expect((await limit(null)).allowed).toBe(true);
  });

  it("starts a new window after a minute", async () => {
    const limit = createPracticeLimiter(getDb, config({ ratePerMinute: 1 }));
    expect((await limit("198.51.100.7")).allowed).toBe(true);
    expect((await limit("198.51.100.7")).allowed).toBe(false);
    await t.sql`update practice_rate_buckets set window_start = now() - interval '61 seconds'`;
    expect((await limit("198.51.100.7")).allowed).toBe(true);
  });

  it("never stores an IP address, only a keyed hash with the practice prefix", async () => {
    const limit = createPracticeLimiter(getDb, config());
    await limit("192.0.2.55");
    const keys = (await t.sql`select key from practice_rate_buckets`).map((r) => String(r.key));
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) {
      expect(k).not.toContain("192.0.2.55");
      expect(k).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("the purge removes old rate-limit rows and keeps recent ones", async () => {
    await t.sql`insert into practice_rate_buckets (key, window_start, count) values
      ('stale', now() - interval '2 hours', 5),
      ('recent', now(), 5)`;
    const out = await purgePractice(t.db);
    expect(out.buckets).toBeGreaterThanOrEqual(1);
    const keys = (await t.sql`select key from practice_rate_buckets`).map((r) => String(r.key));
    expect(keys).not.toContain("stale");
    expect(keys).toContain("recent");
  });
});

describe("practice endpoint end to end (handler + Postgres)", () => {
  const call = (path: string, init: RequestInit = {}, cfg = config()) =>
    handlePractice(new Request(`https://lms.test.invalid/api/practice${path}`, init), {
      config: cfg,
      store: store(),
      limit: createPracticeLimiter(getDb, cfg),
      ip: "203.0.113.200",
    });

  it("saves, lists and fetches over real HTTP-shaped requests, then rate limits with a 429", async () => {
    const c = fresh();
    const cfg = config({ ratePerMinute: 6 });
    const post = await call(`/${c}?key=e2e`, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"name":"Sam"}' }, cfg);
    expect(post.status).toBe(201);
    expect(await post.json()).toEqual({ id: 1, name: "Sam" });
    expect(await (await call(`/${c}?key=e2e`, {}, cfg)).json()).toEqual([{ id: 1, name: "Sam" }]);
    expect(await (await call(`/${c}/1?key=e2e`, {}, cfg)).json()).toEqual({ id: 1, name: "Sam" });
    expect((await call(`/${c}/2?key=e2e`, {}, cfg)).status).toBe(404);
    expect((await call(`/${c}?key=other`, {}, cfg)).status).toBe(200);
    expect((await call("/get", {}, cfg)).status).toBe(200);
    const limited = await call("/get", {}, cfg);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("is a separate database: the LMS migrations create no practice tables, and the practice tables reference nothing", async () => {
    expect(lmsHadPracticeTables).toBe(false);
    const fks = await t.sql`select count(*)::int as n from information_schema.table_constraints where constraint_type = 'FOREIGN KEY' and table_name in ('practice_items', 'practice_rate_buckets')`;
    expect(fks[0]!.n).toBe(0);
  });

  it("never writes to the LMS tables, even though the test database has them", async () => {
    const buckets = await t.sql`select count(*)::int as n from rate_limit_buckets`;
    const audit = await t.sql`select count(*)::int as n from audit_log`;
    const users = await t.sql`select count(*)::int as n from users`;
    expect([buckets[0]!.n, audit[0]!.n, users[0]!.n]).toEqual([0, 0, 0]);
  });
});
