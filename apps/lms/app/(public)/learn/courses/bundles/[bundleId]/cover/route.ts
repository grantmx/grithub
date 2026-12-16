import { bundleCoverForRequest } from "@/lib/server/bundles";
import { evidenceStore } from "@/lib/server/evidenceStore";
import { isUuid } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * GET /learn/courses/bundles/:bundleId/cover (design.md §14, 2026-12-13): a bundle's cover,
 * streamed from private storage like course covers. Public for published
 * bundles; drafts for SDP admins only; 404 otherwise. The URL carries the
 * image's content hash (?v=), so published covers cache for a day.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ bundleId: string }> }): Promise<Response> {
  const { bundleId } = await params;
  if (!isUuid(bundleId)) return notFound();
  const ctx = await getServerCtx();
  const cover = await bundleCoverForRequest(ctx, bundleId, await getActor(ctx));
  if (!cover) return notFound();
  let bytes: Uint8Array | null;
  try {
    bytes = await evidenceStore().read(cover.key);
  } catch (e) {
    console.error(`[bundle-cover] read failed for bundle ${bundleId}: ${(e as Error).message}`);
    return notFound();
  }
  if (!bytes) return notFound();
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": cover.listed ? "public, max-age=86400, stale-while-revalidate=604800" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}

function notFound(): Response {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}
