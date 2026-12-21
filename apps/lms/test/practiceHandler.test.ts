import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "@/next.config";
import { memoryLimit } from "@/lib/practice/memoryLimit";
import { PRACTICE_LIMITS, readPracticeConfig, type PracticeConfig } from "@/lib/practice/config";
import {
  handlePractice,
  type PracticeDeps,
  type PracticeItem,
  type PracticeStore,
} from "@/lib/practice/handler";

// The handler is plain Request in, Response out, so these tests need no server
// and no database. The Postgres store has its own tests (practiceStore.test.ts).

const ORIGIN = "https://lms.test.invalid";
const B = `${ORIGIN}/api/practice`;

function memoryStore(): PracticeStore & { rows: Map<string, PracticeItem[]> } {
  const rows = new Map<string, PracticeItem[]>();
  const k = (ns: string, c: string) => `${ns}/${c}`;
  return {
    rows,
    async add(ns, c, body) {
      const list = rows.get(k(ns, c)) ?? [];
      const item: PracticeItem = { id: (list.at(-1)?.id ?? 0) + 1, ...body };
      rows.set(k(ns, c), [...list, item].slice(-PRACTICE_LIMITS.maxItems));
      return { ok: true, item };
    },
    async list(ns, c) {
      return rows.get(k(ns, c)) ?? [];
    },
    async get(ns, c, id) {
      return (rows.get(k(ns, c)) ?? []).find((i) => i.id === id) ?? null;
    },
  };
}

function deps(over: Partial<Omit<PracticeDeps, "config">> & { config?: Partial<PracticeConfig> } = {}): PracticeDeps & { store: ReturnType<typeof memoryStore> } {
  const store = memoryStore();
  return {
    config: { enabled: true, ratePerMinute: 60, ipSecret: "x", ...over.config },
    store: (over.store as ReturnType<typeof memoryStore>) ?? store,
    limit: over.limit ?? (async () => ({ allowed: true, retryAfterSeconds: 0 })),
    ip: over.ip ?? "203.0.113.9",
  };
}

const call = (path: string, init: RequestInit = {}, d = deps()) =>
  handlePractice(new Request(`${B}${path}`, init), d);
const jsonInit = (body: unknown, method = "POST"): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

function expectCors(res: Response) {
  expect(res.headers.get("access-control-allow-origin")).toBe("*");
  expect(res.headers.get("access-control-allow-methods")).toBe("GET, POST, PUT, PATCH, DELETE, OPTIONS");
  expect(res.headers.get("access-control-allow-headers")).toMatch(/Content-Type/i);
  expect(res.headers.get("access-control-allow-credentials")).toBeNull();
}

afterEach(() => vi.useRealTimers());

describe("practice endpoint: switch and CORS", () => {
  it("is off unless PRACTICE_ENDPOINT_ENABLED is exactly true", () => {
    expect(readPracticeConfig({}).enabled).toBe(false);
    expect(readPracticeConfig({ PRACTICE_ENDPOINT_ENABLED: "TRUE" }).enabled).toBe(false);
    expect(readPracticeConfig({ PRACTICE_ENDPOINT_ENABLED: "1" }).enabled).toBe(false);
    expect(readPracticeConfig({ PRACTICE_ENDPOINT_ENABLED: "true" }).enabled).toBe(true);
  });

  it("answers 503 on every route when switched off, still with CORS and without touching the store or limiter", async () => {
    const limit = vi.fn();
    const d = deps({ config: { enabled: false }, limit });
    for (const [path, init] of [
      ["", {}],
      ["/post", { method: "POST" }],
      ["/get", {}],
      ["/slow", {}],
      ["/fail", {}],
      ["/orders", jsonInit({ a: 1 })],
      ["/orders/1", {}],
      ["/nothing/here/at/all", {}],
    ] as const) {
      const res = await call(path, init, d);
      expect(res.status, path).toBe(503);
      expectCors(res);
      expect(((await res.json()) as { error: string }).error).toMatch(/switched off/);
    }
    expect(limit).not.toHaveBeenCalled();
    expect(d.store.rows.size).toBe(0);
  });

  it("answers a preflight with 204 and CORS, even when switched off, so a page can read the 503 after it", async () => {
    for (const enabled of [true, false]) {
      const res = await call("/post", {
        method: "OPTIONS",
        headers: { Origin: "http://localhost:5500", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" },
      }, deps({ config: { enabled } }));
      expect(res.status).toBe(204);
      expectCors(res);
      expect(await res.text()).toBe("");
    }
  });

  it("sends CORS on success, errors, 404 and 405 alike", async () => {
    for (const res of [
      await call("/get?a=1"),
      await call("/fail"),
      await call("/nope/at/all"),
      await call("/post"),
      await call("/orders", { method: "POST", body: "a=1" }),
    ]) expectCors(res);
  });

  it("never allows credentials or cookies, and never echoes them", async () => {
    const res = await call("/get", { headers: { cookie: "session=secret", authorization: "Bearer secret" } });
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const text = await res.text();
    expect(text).not.toContain("secret");
  });
});

describe("practice endpoint: echo", () => {
  it("POST /post echoes JSON", async () => {
    const res = await call("/post", jsonInit({ name: "Sam", n: [1, 2] }));
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(out).toMatchObject({ method: "POST", json: { name: "Sam", n: [1, 2] }, form: {}, files: {} });
    expect(out.data).toBe('{"name":"Sam","n":[1,2]}');
    expect(out.headers["content-type"]).toBe("application/json");
    expect(out.url).toBe("/api/practice/post");
  });

  it("POST /post with invalid JSON and a JSON content type is 400", async () => {
    const res = await call("/post", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{nope" });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/not valid JSON/);
  });

  it("POST /post reads a urlencoded form; a repeated field is an array", async () => {
    const res = await call("/post", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "name=Sam&like=a&like=b",
    });
    expect((await res.json()).form).toEqual({ name: "Sam", like: ["a", "b"] });
  });

  it("POST /post reads multipart and returns file name, type and size only, never contents", async () => {
    const fd = new FormData();
    fd.append("name", "Sam");
    fd.append("photo", new File(["TOP-SECRET-CONTENTS"], "up.txt", { type: "text/plain" }));
    const res = await call("/post", { method: "POST", body: fd });
    const text = await res.text();
    const out = JSON.parse(text);
    expect(out.form).toEqual({ name: "Sam" });
    expect(out.files).toEqual({ photo: { filename: "up.txt", contentType: "text/plain", bytes: 19 } });
    expect(text).not.toContain("TOP-SECRET-CONTENTS");
  });

  it("POST /post echoes a plain-text body as data", async () => {
    const res = await call("/post", { method: "POST", headers: { "Content-Type": "text/plain" }, body: "hello" });
    expect(await res.json()).toMatchObject({ data: "hello", json: null });
  });

  it("GET /get echoes the query string; repeated keys become arrays", async () => {
    const out = await (await call("/get?q=bread&q=rye&name=Sam")).json();
    expect(out.args).toEqual({ q: ["bread", "rye"], name: "Sam" });
    expect(out.method).toBe("GET");
  });

  it("treats a key called __proto__ as an ordinary key", async () => {
    const res = await call("/get?__proto__=x&__proto__=y");
    expect(JSON.parse(await res.text()).args).toEqual({ ["__proto__"]: ["x", "y"] });
  });

  it("only allows POST on /post and GET on /get (405 with Allow)", async () => {
    const a = await call("/post");
    expect(a.status).toBe(405);
    expect(a.headers.get("allow")).toContain("POST");
    const b = await call("/get", { method: "POST" });
    expect(b.status).toBe(405);
    expect(b.headers.get("allow")).toContain("GET");
  });
});

describe("practice endpoint: other routes", () => {
  it("GET /api/practice is a plain-text banner with the warning and the routes", async () => {
    const res = await call("");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/plain/);
    const text = await res.text();
    expect(text).toMatch(/NEVER send real personal data/);
    for (const route of ["POST /post", "GET  /get", "POST /<name>", "GET  /<name>/<id>", "GET  /slow", "GET  /fail", "X-Practice-Key"]) {
      expect(text).toContain(route);
    }
  });

  it("/fail is always 500 with the fixed message", async () => {
    const res = await call("/fail");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Something went wrong on the server" });
  });

  it("/slow waits, defaults to 2000 and is capped at 10 000 ms", async () => {
    vi.useFakeTimers();
    for (const [qs, waited] of [["?ms=250", 250], ["", 2000], ["?ms=abc", 2000], ["?ms=99999999", 10_000], ["?ms=-5", 0]] as const) {
      const p = call(`/slow${qs}`);
      await vi.advanceTimersByTimeAsync(10_001);
      const res = await p;
      expect(await res.json(), qs).toEqual({ ok: true, waitedMs: waited });
    }
  });

  it("answers 404 with an error for unknown paths", async () => {
    for (const path of ["/Orders", "/a/b/c", "/orders/abc", "/bad_name", "/post/1", "/fail/1"]) {
      const res = await call(path);
      expect(res.status, path).toBe(404);
      expect(Object.keys(await res.json())).toEqual(["error"]);
    }
  });
});

describe("practice endpoint: collections", () => {
  it("POST /<name> needs JSON (415), and answers 201 with { id, ...body }", async () => {
    const d = deps();
    const bad = await call("/orders", { method: "POST", body: "a=1" }, d);
    expect(bad.status).toBe(415);
    const res = await call("/orders", jsonInit({ name: "Sam" }), d);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 1, name: "Sam" });
    const again = await call("/orders", jsonInit({ name: "Pat" }), d);
    expect((await again.json()).id).toBe(2);
  });

  it("the server decides the id, even when the body has one", async () => {
    expect(await (await call("/orders", jsonInit({ id: 99, name: "Sam" }))).json()).toEqual({ id: 1, name: "Sam" });
  });

  it("only accepts a JSON object", async () => {
    for (const body of [[1, 2], "text", 5, null]) {
      expect((await call("/orders", jsonInit(body))).status).toBe(400);
    }
    expect((await call("/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{bad" })).status).toBe(400);
  });

  it("lists a collection and gets one item (404 when missing)", async () => {
    const d = deps();
    await call("/orders", jsonInit({ n: 1 }), d);
    await call("/orders", jsonInit({ n: 2 }), d);
    expect(await (await call("/orders", {}, d)).json()).toEqual([{ id: 1, n: 1 }, { id: 2, n: 2 }]);
    expect(await (await call("/orders/2", {}, d)).json()).toEqual({ id: 2, n: 2 });
    expect((await call("/orders/9", {}, d)).status).toBe(404);
    expect(await (await call("/empty", {}, d)).json()).toEqual([]);
  });

  it("keeps each learner key in its own space; no key means the public space", async () => {
    const d = deps();
    await call("/orders?key=sam-1", jsonInit({ who: "sam" }), d);
    await call("/orders", { ...jsonInit({ who: "pat" }), headers: { "Content-Type": "application/json", "X-Practice-Key": "pat_2" } }, d);
    await call("/orders", jsonInit({ who: "public" }), d);
    expect(await (await call("/orders?key=sam-1", {}, d)).json()).toEqual([{ id: 1, who: "sam" }]);
    expect(await (await call("/orders", { headers: { "X-Practice-Key": "pat_2" } }, d)).json()).toEqual([{ id: 1, who: "pat" }]);
    expect(await (await call("/orders", {}, d)).json()).toEqual([{ id: 1, who: "public" }]);
  });

  it("refuses a key with odd characters (400) rather than guessing", async () => {
    for (const key of ["has space", "a/b", "x".repeat(65), "naïve"]) {
      const res = await call(`/orders?key=${encodeURIComponent(key)}`);
      expect(res.status, key).toBe(400);
    }
  });

  it("never lets a collection use a route's name", async () => {
    for (const name of ["post", "get", "slow", "fail"]) {
      const res = await call(`/${name}`, jsonInit({ a: 1 }), deps());
      expect([200, 405, 500]).toContain(res.status);
    }
    expect((await call("/get", jsonInit({ a: 1 }))).status).toBe(405);
  });

  it("answers 405 for PUT, PATCH and DELETE", async () => {
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const res = await call("/orders", { method }, deps());
      expect(res.status).toBe(405);
      expectCors(res);
    }
  });

  it("says 503 (not a crash) when the store is down, and never logs the body", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken: PracticeStore = {
      add: async () => { throw new Error("password=hunter2 body=SECRET-BODY"); },
      list: async () => { throw new Error("down"); },
      get: async () => { throw new Error("down"); },
    };
    const res = await call("/orders", jsonInit({ secret: "SECRET-BODY" }), deps({ store: broken as ReturnType<typeof memoryStore> }));
    expect(res.status).toBe(503);
    expectCors(res);
    const logged = log.mock.calls.flat().join(" ");
    expect(logged).not.toContain("SECRET-BODY");
    expect(logged).not.toContain("hunter2");
    log.mockRestore();
  });

  it("tells the learner when the practice space is full", async () => {
    const full = { ...memoryStore(), add: async () => ({ ok: false as const, reason: "full" as const }) };
    const res = await call("/orders", jsonInit({ a: 1 }), deps({ store: full as ReturnType<typeof memoryStore> }));
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("300");
  });
});

describe("practice endpoint: limits", () => {
  it("413 when the body is over 1 MB: by Content-Length, and when streamed with none", async () => {
    const big = "x".repeat(PRACTICE_LIMITS.bodyBytes + 1);
    for (const path of ["/post", "/orders"]) {
      const res = await call(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: big });
      expect(res.status, path).toBe(413);
      expectCors(res);
    }
    // No Content-Length: a stream that keeps going.
    const chunk = new Uint8Array(64 * 1024);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent > 20) return c.close();
        sent++;
        c.enqueue(chunk);
      },
    });
    const req = new Request(`${B}/post`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: stream, duplex: "half" } as RequestInit);
    const res = await handlePractice(req, deps());
    expect(res.status).toBe(413);
  });

  it("accepts a body just under 1 MB on /post", async () => {
    const ok = "x".repeat(PRACTICE_LIMITS.bodyBytes - 10);
    const res = await call("/post", { method: "POST", headers: { "Content-Type": "text/plain" }, body: ok });
    expect(res.status).toBe(200);
  });

  it("keeps saved items to 16 KB (413)", async () => {
    const res = await call("/orders", jsonInit({ blob: "x".repeat(PRACTICE_LIMITS.itemBytes) }));
    expect(res.status).toBe(413);
  });

  it("rejects a NUL character the database cannot keep (400)", async () => {
    const res = await call("/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"a":"x\\u0000y"}' });
    expect(res.status).toBe(400);
  });

  it("rate limits with 429, a clear body and Retry-After, before doing any work", async () => {
    const d = deps({ limit: async () => ({ allowed: false, retryAfterSeconds: 17 }) });
    const res = await call("/orders", jsonInit({ a: 1 }), d);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("17");
    expectCors(res);
    const { error } = (await res.json()) as { error: string };
    expect(error).toMatch(/Too many requests/);
    expect(error).toMatch(/17 seconds/);
    expect(d.store.rows.size).toBe(0);
  });

  it("does not rate limit preflights, and keeps working if the limiter itself fails", async () => {
    const limit = vi.fn(async () => { throw new Error("db down"); });
    const pre = await call("/post", { method: "OPTIONS" }, deps({ limit }));
    expect(pre.status).toBe(204);
    expect(limit).not.toHaveBeenCalled();
    const res = await call("/get?a=1", {}, deps({ limit }));
    expect(res.status).toBe(200);
  });

  it("passes the client address to the limiter and nothing else", async () => {
    const limit = vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 }));
    await call("/get", {}, deps({ limit, ip: "198.51.100.4" }));
    expect(limit).toHaveBeenCalledExactlyOnceWith("198.51.100.4");
  });
});

describe("practice endpoint: wiring", () => {
  it("next.config marks the practice paths cross-origin and uncached, after the same-origin default", async () => {
    const rules = await nextConfig.headers!();
    const last = (source: string, key: string) =>
      rules
        .filter((r) => r.source === source || r.source === "/:path*")
        .flatMap((r) => r.headers)
        .filter((h) => h.key === key)
        .at(-1)?.value;
    for (const source of ["/api/practice", "/api/practice/:path*"]) {
      expect(last(source, "Cross-Origin-Resource-Policy")).toBe("cross-origin");
      expect(last(source, "Cache-Control")).toBe("private, no-store");
    }
    expect(last("/learn/courses/:id", "Cross-Origin-Resource-Policy")).toBe("same-origin");
  });

  it("the practice code reads no session, user or other LMS setting", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const path = await import("node:path");
    const files = [
      ...readdirSync(path.resolve(__dirname, "../lib/practice")).map((f) => path.resolve(__dirname, "../lib/practice", f)),
      path.resolve(__dirname, "../lib/server/practiceStore.ts"),
      path.resolve(__dirname, "../lib/server/practiceDb.ts"),
      path.resolve(__dirname, "../lib/server/practiceSchema.ts"),
      path.resolve(__dirname, "../app/api/cron/practice-purge/route.ts"),
      path.resolve(__dirname, "../app/api/practice/[[...path]]/route.ts"),
    ];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/readAuthConfig|SESSION_SECRET|loadAccessContext|sessionCookieName|getServerCtx|\bgetDb\b|(?<!PRACTICE_)DATABASE_URL|rate_limit_buckets|from "db"[^;]*\b(users|sessions)\b/);
      expect(src, f).not.toMatch(/process\.env\.(?!PRACTICE_|CRON)/);
    }
  });
});

describe("practice endpoint: memory fallback limiter", () => {
  it("counts per address for a minute, then starts over", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) expect(memoryLimit("fallback-a", 3, t0 + i).allowed).toBe(true);
    const over = memoryLimit("fallback-a", 3, t0 + 10);
    expect(over.allowed).toBe(false);
    expect(over.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(memoryLimit("fallback-b", 3, t0 + 10).allowed).toBe(true);
    expect(memoryLimit("fallback-a", 3, t0 + 61_000).allowed).toBe(true);
  });
});
