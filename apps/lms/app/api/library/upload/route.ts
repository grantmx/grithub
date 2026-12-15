import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { AccessDeniedError } from "@/lib/server/auth";
import { LibraryError, libraryUploadPolicy } from "@/lib/server/library";
import { RateLimitError } from "@/lib/server/ratelimit";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * POST /api/library/upload: a short-lived Vercel Blob client-upload token for
 * one library file (facilitators, SDP admins and super admins; private
 * access; 50 MB; one allowed type by extension). The file goes straight from
 * the browser to storage; the manager then confirms it (server action),
 * which checks its content, checksums it and adds it to the library.
 */
export async function POST(request: Request): Promise<Response> {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  if (!actor)
    return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) =>
        libraryUploadPolicy(ctx, actor, pathname),
    });
    return NextResponse.json(json);
  } catch (e) {
    if (e instanceof LibraryError)
      return NextResponse.json({ error: e.message }, { status: 400 });
    if (e instanceof AccessDeniedError)
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    if (e instanceof RateLimitError)
      return NextResponse.json({ error: e.message }, { status: 429 });
    throw e;
  }
}
