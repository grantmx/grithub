import { ORG } from "@/lib/tenant";
import { PRACTICE_LIMITS, type PracticeConfig } from "./config";
import { buildEcho, EchoBodyError } from "./echo";
import {
  BodyTooLargeError,
  declaredTooLarge,
  errorResponse,
  jsonResponse,
  preflightResponse,
  readBodyLimited,
  textResponse,
} from "./http";

/** One stored collection item, as returned to the learner: `{ id, ...body }`. */
export type PracticeItem = { id: number } & Record<string, unknown>;

export type AddResult = { ok: true; item: PracticeItem } | { ok: false; reason: "full" };

/** Where /<name> collections live. Tests use a memory copy; production uses Postgres. */
export type PracticeStore = {
  add(namespace: string, collection: string, body: Record<string, unknown>): Promise<AddResult>;
  list(namespace: string, collection: string): Promise<PracticeItem[]>;
  get(namespace: string, collection: string, id: number): Promise<PracticeItem | null>;
};

export type LimitResult = { allowed: boolean; retryAfterSeconds: number };

export type PracticeDeps = {
  config: PracticeConfig;
  store: PracticeStore;
  /** Count one request from this client; null when the address is unknown. */
  limit: (ip: string | null) => Promise<LimitResult>;
  ip: string | null;
};

export const PRACTICE_PREFIX = "/api/practice";
/** Names with a route of their own: never collections. */
const RESERVED = new Set(["post", "get", "slow", "fail"]);
const COLLECTION_RE = /^[a-z0-9-]{1,64}$/;
const KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
const ID_RE = /^[0-9]{1,9}$/;
export const PUBLIC_NAMESPACE = "public";

function banner(origin: string, config: PracticeConfig): string {
  const base = `${origin}${PRACTICE_PREFIX}`;
  return [
    `${ORG.shortName} practice endpoint`,
    "",
    "!! NEVER send real personal data here. Use made-up names, emails and numbers. !!",
    "Anyone who knows your key can read what you save. Everything is deleted after 24 hours.",
    "",
    `Address for your practice pages:  ${base}`,
    "",
    "  POST /post                    Sends back what you posted (JSON, a form, or a form with files)",
    "  GET  /get?name=Sam            Sends back the query string",
    "  POST /<name>                  Saves a JSON object and answers 201 with an id, e.g. POST /orders",
    "  GET  /<name>                  Lists what you saved so far (newest 100)",
    "  GET  /<name>/<id>             Gets one saved item (404 if it is not there)",
    "  GET  /slow?ms=2000            Answers after a delay (to test your Loading... message). Up to 10000.",
    "  GET  /fail                    Always answers 500 (to test your error message)",
    "",
    "Your own space: add ?key=my-made-up-word to the address, or send the header X-Practice-Key.",
    "Without a key you share the public space with everybody.",
    "Saving needs the header Content-Type: application/json and a JSON object (max 16 KB).",
    `Limits: about ${config.ratePerMinute} requests a minute, 1 MB per request, 100 items per collection.`,
    "",
  ].join("\n");
}

function methodNotAllowed(allow: string): Response {
  return errorResponse(405, `Method not allowed. Use ${allow.replace(", OPTIONS", "")}.`, { Allow: allow });
}

/** Parse the learner key: `?key=` or the X-Practice-Key header; none means the shared public space. */
function namespaceOf(req: Request, url: URL): string | Response {
  const raw = url.searchParams.get("key") || req.headers.get("x-practice-key") || "";
  if (raw === "") return PUBLIC_NAMESPACE;
  if (!KEY_RE.test(raw)) {
    return errorResponse(400, "Your key can use letters, numbers, - and _ only, up to 64 characters.");
  }
  return raw;
}

async function echoRoute(req: Request, withBody: boolean): Promise<Response> {
  if (withBody && declaredTooLarge(req)) return tooLarge();
  try {
    const body = withBody ? await readBodyLimited(req) : new Uint8Array(0);
    return jsonResponse(200, await buildEcho(req, body));
  } catch (e) {
    if (e instanceof BodyTooLargeError) return tooLarge();
    if (e instanceof EchoBodyError) return errorResponse(400, e.message);
    throw e;
  }
}

function tooLarge(): Response {
  return errorResponse(413, "The request is too big. The limit is 1 MB.");
}

async function saveRoute(req: Request, url: URL, deps: PracticeDeps, collection: string): Promise<Response> {
  const ns = namespaceOf(req, url);
  if (ns instanceof Response) return ns;
  if (declaredTooLarge(req)) return tooLarge();
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return errorResponse(415, "Send the data as JSON with the header Content-Type: application/json");
  }
  let bytes: Uint8Array;
  try {
    bytes = await readBodyLimited(req);
  } catch (e) {
    if (e instanceof BodyTooLargeError) return tooLarge();
    throw e;
  }
  const text = new TextDecoder().decode(bytes);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text || "{}");
  } catch {
    return errorResponse(400, "The body is not valid JSON");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return errorResponse(400, "Send a JSON object, for example {\"name\": \"Sam\"}");
  }
  if (bytes.byteLength > PRACTICE_LIMITS.itemBytes) {
    return errorResponse(413, "Saved items are limited to 16 KB. Send something smaller.");
  }
  // Postgres cannot keep a NUL character inside JSON text.
  if (text.includes("\\u0000")) return errorResponse(400, "The body contains a character that cannot be saved (\\u0000).");
  // The server decides the id, so a body that has its own "id" does not win.
  const body = { ...(parsed as Record<string, unknown>) };
  delete body.id;
  const result = await deps.store.add(ns, collection, body);
  if (!result.ok) {
    return errorResponse(503, "The practice space is full right now. Please try again in a little while.", {
      "Retry-After": "300",
    });
  }
  return jsonResponse(201, result.item);
}

async function readRoute(req: Request, url: URL, deps: PracticeDeps, collection: string, id: string | undefined): Promise<Response> {
  const ns = namespaceOf(req, url);
  if (ns instanceof Response) return ns;
  if (id === undefined) return jsonResponse(200, await deps.store.list(ns, collection));
  const item = await deps.store.get(ns, collection, Number(id));
  return item ? jsonResponse(200, item) : errorResponse(404, "Not found");
}

/** /slow?ms=: whole milliseconds from 0 to 10 000; missing or not a number means 2000. */
function slowMs(url: URL): number {
  const raw = url.searchParams.get("ms");
  const asked = raw ? Number(raw) : Number.NaN;
  if (!Number.isFinite(asked)) return PRACTICE_LIMITS.slowDefaultMs;
  return Math.min(Math.max(Math.trunc(asked), 0), PRACTICE_LIMITS.slowMaxMs);
}

function notFound(req: Request, pathname: string): Response {
  const shown = pathname.length > 120 ? `${pathname.slice(0, 120)}...` : pathname;
  return errorResponse(404, `Not found: ${req.method} ${shown}`);
}

/**
 * Every request under /api/practice. Order matters: preflights always answer
 * (with CORS) so a page can read the later 503 or 429; switched-off and
 * rate-limit checks come before any work; every response carries CORS.
 */
export async function handlePractice(req: Request, deps: PracticeDeps): Promise<Response> {
  if (req.method === "OPTIONS") return preflightResponse();
  if (!deps.config.enabled) {
    return errorResponse(503, "The practice endpoint is switched off right now. Ask your facilitator.");
  }

  // A broken rate-limit store must not take the whole practice service down.
  const limit = await deps.limit(deps.ip).catch(() => ({ allowed: true, retryAfterSeconds: 0 }));
  if (!limit.allowed) {
    return errorResponse(
      429,
      `Too many requests. You can send about ${deps.config.ratePerMinute} requests a minute. Wait ${limit.retryAfterSeconds} seconds and try again.`,
      { "Retry-After": String(limit.retryAfterSeconds) },
    );
  }

  const url = new URL(req.url);
  const rest = url.pathname.startsWith(PRACTICE_PREFIX) ? url.pathname.slice(PRACTICE_PREFIX.length) : url.pathname;
  const parts = rest.split("/").filter(Boolean);
  const [first, second, ...more] = parts;
  const method = req.method;

  try {
    if (first === undefined) {
      if (method === "GET" || method === "HEAD") return textResponse(200, banner(url.origin, deps.config));
      return methodNotAllowed("GET, OPTIONS");
    }
    if (more.length > 0) return notFound(req, url.pathname);

    switch (first) {
      case "post":
        if (second !== undefined) return notFound(req, url.pathname);
        return method === "POST" ? await echoRoute(req, true) : methodNotAllowed("POST, OPTIONS");
      case "get":
        if (second !== undefined) return notFound(req, url.pathname);
        return method === "GET" ? await echoRoute(req, false) : methodNotAllowed("GET, OPTIONS");
      case "slow": {
        if (second !== undefined) return notFound(req, url.pathname);
        if (method !== "GET") return methodNotAllowed("GET, OPTIONS");
        const ms = slowMs(url);
        await new Promise((r) => setTimeout(r, ms));
        return jsonResponse(200, { ok: true, waitedMs: ms });
      }
      case "fail":
        if (second !== undefined) return notFound(req, url.pathname);
        return errorResponse(500, "Something went wrong on the server");
    }

    if (RESERVED.has(first) || !COLLECTION_RE.test(first)) return notFound(req, url.pathname);
    if (second !== undefined && !ID_RE.test(second)) return notFound(req, url.pathname);

    if (method === "POST" && second === undefined) return await saveRoute(req, url, deps, first);
    if (method === "GET" || method === "HEAD") return await readRoute(req, url, deps, first, second);
    return methodNotAllowed(second === undefined ? "GET, POST, OPTIONS" : "GET, OPTIONS");
  } catch (e) {
    // Never log request bodies, keys or addresses: the error name only.
    console.error(`[practice] request failed: ${e instanceof Error ? e.name : "error"}`);
    return errorResponse(503, "The practice service could not finish that request. Please try again.");
  }
}
