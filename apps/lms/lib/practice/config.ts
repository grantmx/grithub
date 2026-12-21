/**
 * Practice endpoint settings (ADR-027). The routes under /api/practice stand in
 * for httpbin.org and the facilitator's test API for the HTML Programmer
 * practicals. They read only the three PRACTICE_* variables below: never the
 * session secret, never any other LMS setting.
 */

export const PRACTICE_LIMITS = {
  /** Largest request body, in bytes. Above this: 413. */
  bodyBytes: 1024 * 1024,
  /** Largest JSON item kept in a collection, in bytes. Items are stored, so the cap is lower. */
  itemBytes: 16 * 1024,
  /** Items kept per collection. The oldest are dropped after that. */
  maxItems: 100,
  /** Everything stored expires after this many hours. */
  ttlHours: 24,
  /** Most rows the practice table may hold at once, so it can never fill the database. */
  maxRows: 20_000,
  /** /slow?ms= is capped here. */
  slowMaxMs: 10_000,
  slowDefaultMs: 2000,
} as const;

export type PracticeConfig = {
  /** PRACTICE_ENDPOINT_ENABLED must be exactly "true"; anything else switches every route off (503). */
  enabled: boolean;
  /** Requests per minute per IP address. */
  ratePerMinute: number;
  /** Key for hashing IP addresses in the rate-limit table (they are never stored raw). */
  ipSecret: string;
};

const DEFAULT_RATE = 60;

export function readPracticeConfig(
  env: Record<string, string | undefined> = process.env,
): PracticeConfig {
  const rate = Number.parseInt(env.PRACTICE_RATE_LIMIT_PER_MINUTE ?? "", 10);
  return {
    enabled: env.PRACTICE_ENDPOINT_ENABLED === "true",
    ratePerMinute: Number.isFinite(rate) && rate >= 1 && rate <= 6000 ? rate : DEFAULT_RATE,
    // Optional. Without it IPs are still hashed (with a fixed label) and each row lasts one minute.
    ipSecret: env.PRACTICE_IP_HASH_SECRET || "practice-endpoint",
  };
}
