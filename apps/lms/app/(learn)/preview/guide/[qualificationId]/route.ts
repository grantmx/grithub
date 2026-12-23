import { AccessDeniedError } from "@/lib/server/auth";
import { isUuid } from "@/lib/server/input";
import { PreviewError, previewGuideUrl } from "@/lib/server/preview";
import { RateLimitError } from "@/lib/server/ratelimit";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * GET /preview/guide/:qualificationId: the learner guide download for staff
 * previewing a course (super admins, SDP admins, assessors, moderators).
 * Redirects to a 5-minute signed link; nothing is recorded.
 */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ qualificationId: string }> }): Promise<Response> {
  const { qualificationId } = await params;
  if (!isUuid(qualificationId)) return new Response("Not found", { status: 404 });
  const ctx = await getServerCtx();
  try {
    const url = await previewGuideUrl(ctx, await getActor(ctx), qualificationId);
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof AccessDeniedError) return new Response("Forbidden", { status: 403 });
    if (e instanceof PreviewError) return new Response("Not found", { status: 404 });
    if (e instanceof RateLimitError) return new Response("Too many requests", { status: 429, headers: { "Retry-After": String(e.retryAfterSeconds) } });
    throw e;
  }
}
