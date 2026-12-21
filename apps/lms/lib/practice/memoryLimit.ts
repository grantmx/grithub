import type { LimitResult } from "./handler";

/**
 * Per-instance fallback for the rate limit, used only while the practice
 * database cannot count (down, asleep and failing, or not set up). It is
 * weaker than the database limit (each serverless instance counts alone) but
 * keeps the echo routes from being completely open.
 */
const WINDOW_MS = 60_000;
const MAX_TRACKED = 5000;
const windows = new Map<string, { start: number; count: number }>();

export function memoryLimit(ip: string | null, perMinute: number, now = Date.now()): LimitResult {
  const key = ip ?? "unknown";
  if (windows.size > MAX_TRACKED) {
    for (const [k, w] of windows) if (now - w.start >= WINDOW_MS) windows.delete(k);
    if (windows.size > MAX_TRACKED) windows.clear();
  }
  let w = windows.get(key);
  if (!w || now - w.start >= WINDOW_MS) {
    w = { start: now, count: 0 };
    windows.set(key, w);
  }
  w.count++;
  return { allowed: w.count <= perMinute, retryAfterSeconds: Math.max(1, Math.ceil((w.start + WINDOW_MS - now) / 1000)) };
}
