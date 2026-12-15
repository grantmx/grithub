import { isUuid } from "@/lib/server/input";
import { AccessDeniedError } from "@/lib/server/auth";
import {
  LibraryError,
  type OpenMode,
  openLibraryResource,
} from "@/lib/server/library";
import { libraryThumbnailBytes } from "@/lib/server/libraryThumbs";
import { RateLimitError } from "@/lib/server/ratelimit";
import { getActor, getServerCtx } from "@/lib/server/request";

const MODES: readonly string[] = ["view", "download", "open", "thumbnail"];

/**
 * GET /library/:id/(view|download|open) (design.md §14, 2026-12-15): counts
 * the open, then redirects to a 5-minute signed link to the file (download
 * asks the browser to save it) or to the link's address. Hidden or unknown
 * items are 404 for learners. /thumbnail returns the item's stored picture
 * (a small JPEG; the ?v= in its address changes with the picture, so
 * browsers may keep it for a day).
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ resourceId: string; mode: string }> },
): Promise<Response> {
  const { resourceId, mode } = await params;
  if (!isUuid(resourceId) || !MODES.includes(mode))
    return new Response("Not found", { status: 404 });
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  if (!actor) return new Response("Sign in", { status: 401 });
  try {
    if (mode === "thumbnail") {
      const bytes = await libraryThumbnailBytes(ctx, actor, resourceId);
      return new Response(Buffer.from(bytes), {
        headers: {
          "Content-Type": "image/jpeg",
          "Cache-Control": "private, max-age=86400, immutable",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const url = await openLibraryResource(
      ctx,
      actor,
      resourceId,
      mode as OpenMode,
    );
    return new Response(null, {
      status: 302,
      headers: {
        Location: url,
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (e) {
    if (e instanceof LibraryError)
      return new Response("Not found", { status: 404 });
    if (e instanceof AccessDeniedError)
      return new Response("Forbidden", { status: 403 });
    if (e instanceof RateLimitError)
      return new Response("Too many requests", { status: 429 });
    throw e;
  }
}
