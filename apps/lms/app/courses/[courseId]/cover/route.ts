import { decide } from "@/lib/access";
import { PUBLISHER } from "@/lib/server/catalogue";
import { coverForRequest } from "@/lib/server/coursePage";
import { evidenceStore } from "@/lib/server/evidenceStore";
import { isUuid } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * GET /courses/:courseId/cover (ADR-023): a course's cover image, streamed
 * from private storage (never a storage link). Public for published courses,
 * since course pages are public; drafts only for SDP admins and super admins
 * (the preview in Admin → Courses). Everyone else gets 404. The URL carries
 * the image's content hash (?v=), so published covers cache for a day.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> },
): Promise<Response> {
  const { courseId } = await params;
  if (!isUuid(courseId)) return notFound();
  const ctx = await getServerCtx();
  let cover = await coverForRequest(ctx, courseId, false);
  if (!cover) {
    // Only signed-in publishers may preview a draft course's cover.
    const actor = await getActor(ctx);
    if (actor && decide(PUBLISHER, actor).result === "allow") {
      cover = await coverForRequest(ctx, courseId, true);
    }
  }
  if (!cover) return notFound();
  const bytes = await evidenceStore().read(cover.key);
  if (!bytes) return notFound();
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": cover.listed
        ? "public, max-age=86400, stale-while-revalidate=604800"
        : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}

function notFound(): Response {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}

