import { readPracticeConfig } from "@/lib/practice/config";
import { handlePractice } from "@/lib/practice/handler";
import { createPracticeLimiter, createPracticeStore } from "@/lib/server/practiceStore";
import { clientIp, getDb } from "@/lib/server/request";

// The practice endpoint for the HTML Programmer practicals (ADR-027), public
// and cross-origin on purpose: learners call it from pages on localhost and
// GitHub Pages. It never reads a session, a user or any other LMS table, and
// it is off unless PRACTICE_ENDPOINT_ENABLED is "true". See ./README.md.
export const dynamic = "force-dynamic";
// /slow waits up to 10 seconds.
export const maxDuration = 20;

function run(req: Request): Promise<Response> {
  const config = readPracticeConfig();
  return handlePractice(req, {
    config,
    store: createPracticeStore(getDb),
    limit: createPracticeLimiter(getDb, config),
    ip: clientIp(req.headers),
  });
}

export const GET = run;
export const POST = run;
export const PUT = run;
export const PATCH = run;
export const DELETE = run;
export const OPTIONS = run;
