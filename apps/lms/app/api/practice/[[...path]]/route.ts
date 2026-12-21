import { readPracticeConfig } from "@/lib/practice/config";
import { handlePractice } from "@/lib/practice/handler";
import { memoryLimit } from "@/lib/practice/memoryLimit";
import { getPracticeDb } from "@/lib/server/practiceDb";
import { createPracticeLimiter, createPracticeStore } from "@/lib/server/practiceStore";
import { clientIp } from "@/lib/server/request";

// The practice endpoint for the HTML Programmer practicals (ADR-027), public
// and cross-origin on purpose: learners call it from pages on localhost and
// GitHub Pages. It never reads a session, a user or any LMS table, and its
// data lives in its own database (PRACTICE_DATABASE_URL), never the LMS one.
// It is off unless PRACTICE_ENDPOINT_ENABLED is "true". See ./README.md.
export const dynamic = "force-dynamic";
// /slow waits up to 10 seconds.
export const maxDuration = 20;

function run(req: Request): Promise<Response> {
  const config = readPracticeConfig();
  const dbLimit = createPracticeLimiter(getPracticeDb, config);
  return handlePractice(req, {
    config,
    store: createPracticeStore(getPracticeDb),
    // If the practice database cannot count, count in memory instead of not at all.
    limit: (ip) => dbLimit(ip).catch(() => memoryLimit(ip, config.ratePerMinute)),
    ip: clientIp(req.headers),
  });
}

export const GET = run;
export const POST = run;
export const PUT = run;
export const PATCH = run;
export const DELETE = run;
export const OPTIONS = run;
