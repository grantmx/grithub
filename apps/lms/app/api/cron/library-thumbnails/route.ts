import { runCron } from "@/lib/server/cron";
import { fillMissingLibraryThumbnails } from "@/lib/server/libraryThumbs";

// Vercel Cron, daily 03:00 UTC: make missing library pictures (files and
// website links), retrying ones that failed after 7 days (design.md §14,
// 2026-12-15). Up to 25 items a run.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export function GET(req: Request): Promise<Response> {
  return runCron(req, (ctx) => fillMissingLibraryThumbnails(ctx));
}
