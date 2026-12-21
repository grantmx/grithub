import { PRACTICE_LIMITS } from "./config";

/** CORS for every response (ADR-027). No credentials and no cookies: the origin is "*". */
export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  // X-Practice-Key is the learner's collection key; browsers ask for it in the preflight.
  "Access-Control-Allow-Headers": "Content-Type, X-Practice-Key",
  // Lets a page read the wait time on a 429.
  "Access-Control-Expose-Headers": "Retry-After",
};

const BASE_HEADERS: Record<string, string> = {
  ...CORS_HEADERS,
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  // Next's global header is same-origin; practice pages are on other origins.
  "Cross-Origin-Resource-Policy": "cross-origin",
};

export function jsonResponse(
  status: number,
  body: unknown,
  extra: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { ...BASE_HEADERS, "Content-Type": "application/json; charset=utf-8", ...extra },
  });
}

export function textResponse(status: number, body: string, extra: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { ...BASE_HEADERS, "Content-Type": "text/plain; charset=utf-8", ...extra },
  });
}

export function preflightResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: { ...BASE_HEADERS, "Access-Control-Max-Age": "86400" },
  });
}

export function errorResponse(status: number, message: string, extra: Record<string, string> = {}): Response {
  return jsonResponse(status, { error: message }, extra);
}

export class BodyTooLargeError extends Error {
  constructor() {
    super("Request body too large");
    this.name = "BodyTooLargeError";
  }
}

/** True when the Content-Length header alone already says the body is too big. */
export function declaredTooLarge(req: Request, max = PRACTICE_LIMITS.bodyBytes): boolean {
  const n = Number(req.headers.get("content-length"));
  return Number.isFinite(n) && n > max;
}

/**
 * Read the body, stopping (and throwing) as soon as it passes `max` bytes, so a
 * chunked upload with no Content-Length cannot get past the limit.
 */
export async function readBodyLimited(req: Request, max = PRACTICE_LIMITS.bodyBytes): Promise<Uint8Array> {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      throw new BodyTooLargeError();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}
