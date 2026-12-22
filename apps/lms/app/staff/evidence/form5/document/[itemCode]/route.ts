import { AccessDeniedError } from "@/lib/server/auth";
import { CommsError } from "@/lib/server/comms";
import { documentFileUrl } from "@/lib/server/complianceDocs";
import { RateLimitError } from "@/lib/server/ratelimit";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * GET /staff/evidence/form5/document/:itemCode: open a manual Form 5
 * document's file (e.g. 4.1.5, the ISP contract) through a 5-minute signed
 * link (SDP admins and evaluators; audited).
 */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ itemCode: string }> }): Promise<Response> {
  const { itemCode } = await params;
  if (!/^4\.[1-4]\.\d{1,2}$/.test(itemCode)) return new Response("Not found", { status: 404 });
  const ctx = await getServerCtx();
  try {
    const url = await documentFileUrl(ctx, await getActor(ctx), itemCode);
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof AccessDeniedError) return new Response("Forbidden", { status: 403 });
    if (e instanceof CommsError) return new Response(e.code === "not_found" ? "Not found" : e.message, { status: e.code === "not_found" ? 404 : 400 });
    if (e instanceof RateLimitError) return new Response("Too many tries", { status: 429, headers: { "Retry-After": String(e.retryAfterSeconds) } });
    throw e;
  }
}
