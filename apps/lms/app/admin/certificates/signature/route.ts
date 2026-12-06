import { AccessDeniedError } from "@/lib/server/auth";
import { signatureImage } from "@/lib/server/certificates";
import { getActor, getServerCtx } from "@/lib/server/request";

/** GET /admin/certificates/signature: the signatory's image, for the admin preview only. */
export async function GET(): Promise<Response> {
  const ctx = await getServerCtx();
  try {
    const png = await signatureImage(ctx, await getActor(ctx));
    if (!png) return new Response("Not found", { status: 404 });
    return new Response(Buffer.from(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof AccessDeniedError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
