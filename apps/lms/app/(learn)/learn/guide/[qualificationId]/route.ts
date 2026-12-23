import { AccessDeniedError } from "@/lib/server/auth";
import { CommsError } from "@/lib/server/comms";
import { learnerGuideUrl } from "@/lib/server/complianceDocs";
import { LearningError } from "@/lib/server/learning";
import { RateLimitError } from "@/lib/server/ratelimit";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * GET /learn/guide/:qualificationId: download the programme's learner guide
 * through a 5-minute signed link. Signed-in learners enrolled in the programme
 * only; the file itself stays in private storage.
 */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ qualificationId: string }> }): Promise<Response> {
  const { qualificationId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(qualificationId)) return new Response("Not found", { status: 404 });
  const ctx = await getServerCtx();
  try {
    const url = await learnerGuideUrl(ctx, await getActor(ctx), qualificationId);
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof AccessDeniedError) return new Response("Forbidden", { status: 403 });
    if (e instanceof LearningError) return new Response(e.code === "not_enrolled" ? "Forbidden" : "Not found", { status: e.code === "not_enrolled" ? 403 : 404 });
    if (e instanceof CommsError) return new Response("Not found", { status: 404 });
    if (e instanceof RateLimitError) return new Response("Too many requests", { status: 429, headers: { "Retry-After": String(e.retryAfterSeconds) } });
    throw e;
  }
}
