import { decide } from "@/lib/access";
import { byteRange } from "@/lib/byteRange";
import { PUBLISHER } from "@/lib/server/catalogue";
import { welcomeForRequest } from "@/lib/server/courseWelcome";
import { evidenceStore } from "@/lib/server/evidenceStore";
import { isUuid } from "@/lib/server/input";
import { PREVIEW } from "@/lib/server/preview";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * GET /learn/courses/:courseId/welcome (design.md §14, 2026-12-13): Fundisa's
 * welcome for a course, streamed from private storage (never a storage link)
 * and same-origin, so the orb can follow the voice. Public for published
 * courses, like the cover; drafts only for publishers and people who preview
 * courses. Everyone else gets 404. The URL carries the recording's hash
 * (?v=), so published welcomes cache for a day. Byte ranges are honoured so
 * the orb's ↺ 10 s works on every browser.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
): Promise<Response> {
  const { courseId } = await params;
  if (!isUuid(courseId)) return notFound();
  const ctx = await getServerCtx();
  let welcome = await welcomeForRequest(ctx, courseId, false);
  if (!welcome) {
    const actor = await getActor(ctx);
    if (actor && (decide(PUBLISHER, actor).result === "allow" || decide(PREVIEW, actor).result === "allow")) {
      welcome = await welcomeForRequest(ctx, courseId, true);
    }
  }
  if (!welcome) return notFound();
  let bytes: Uint8Array | null;
  try {
    bytes = await evidenceStore().read(welcome.key);
  } catch (e) {
    console.error(`[course-welcome] read failed for course ${courseId}: ${(e as Error).message}`);
    return notFound();
  }
  if (!bytes) return notFound();

  const headers: Record<string, string> = {
    "Content-Type": "audio/mpeg",
    "Accept-Ranges": "bytes",
    "Cache-Control": welcome.listed ? "public, max-age=86400, stale-while-revalidate=604800" : "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  const range = byteRange(req.headers.get("range"), bytes.byteLength);
  if (range === "unsatisfiable") {
    return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${bytes.byteLength}` } });
  }
  if (range) {
    const [start, end] = range;
    return new Response(Buffer.from(bytes.subarray(start, end + 1)), {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${bytes.byteLength}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new Response(Buffer.from(bytes), { headers: { ...headers, "Content-Length": String(bytes.byteLength) } });
}

function notFound(): Response {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}
