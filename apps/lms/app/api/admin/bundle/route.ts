import { revalidatePath } from "next/cache";
import { AccessDeniedError } from "@/lib/server/auth";
import { BundleError, saveBundle } from "@/lib/server/bundles";
import { COVER_MAX_BYTES } from "@/lib/server/courseCover";
import { isUuid } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * POST /api/admin/bundle (Admin → Courses → Bundles, design.md §14,
 * 2026-12-13): create or save a bundle, with its cover. A route rather than
 * a server action because covers can be up to 4 MB. Same-origin only; the
 * proxy checks the role (SDP admin, passkey) and saveBundle authorizes again.
 * With JavaScript the form gets JSON back; without it, a 303 to the edit page.
 */
const MAX_BODY_BYTES = COVER_MAX_BYTES + 100_000;

type Result = { ok: true; message: string; bundleId: string } | { ok: false; error: string };

export async function POST(request: Request): Promise<Response> {
  const ctx = await getServerCtx();
  if (request.headers.get("origin") !== ctx.config.origin) {
    return Response.json({ ok: false, error: "Bad origin." }, { status: 403 });
  }
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
  const respond = (result: Result, bundleId: string | null, status = 200) => {
    if (wantsJson) return Response.json(result, { status });
    const base = bundleId ? `/admin/courses/bundles/${bundleId}/edit` : "/admin/courses/bundles/new";
    const params = new URLSearchParams(result.ok ? { saved: "1" } : { error: result.error });
    return new Response(null, { status: 303, headers: { Location: `${base}?${params}` } });
  };

  const actor = await getActor(ctx);
  if (!actor) return Response.json({ ok: false, error: "Sign in again." }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return respond({ ok: false, error: `The image is larger than ${COVER_MAX_BYTES / 1_000_000} MB.` }, null, 413);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return respond({ ok: false, error: "That didn't upload. Please try again." }, null, 400);
  }
  const rawId = String(form.get("bundleId") ?? "");
  const bundleId = rawId && isUuid(rawId) ? rawId : null;
  if (rawId && !bundleId) return respond({ ok: false, error: "Bundle not found." }, null, 400);
  const courseIds = form.getAll("courseId").map(String);
  if (courseIds.some((c) => !isUuid(c))) return respond({ ok: false, error: "Reload the page and try again." }, bundleId, 400);
  const file = form.get("cover");
  const coverFile = file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : null;

  try {
    const saved = await saveBundle(ctx, actor, {
      bundleId,
      title: String(form.get("title") ?? ""),
      summary: String(form.get("summary") ?? ""),
      courseIds,
      coverAlt: String(form.get("coverAlt") ?? ""),
      coverFile,
      removeCover: form.get("removeCover") === "1",
    });
    revalidatePath("/admin/courses/bundles");
    revalidatePath(`/admin/courses/bundles/${saved.bundleId}/edit`);
    revalidatePath("/learn/courses");
    revalidatePath("/learn/courses/bundles");
    revalidatePath(`/bundles/${saved.bundleId}`);
    return respond({ ok: true, message: saved.created ? "Bundle created." : "Bundle saved.", bundleId: saved.bundleId }, saved.bundleId);
  } catch (e) {
    if (e instanceof BundleError) return respond({ ok: false, error: e.message }, bundleId, 400);
    if (e instanceof AccessDeniedError) {
      const error = e.decision.result === "stepup" ? "Add a passkey to make changes." : "You can't change bundles.";
      return respond({ ok: false, error }, bundleId, 403);
    }
    // Drizzle's "Failed query" message carries the parameters (the title and
    // description), so only the database's own message is logged for those;
    // other errors (e.g. Vercel Blob's) log their message, which holds ids only.
    const err = e instanceof Error ? e : new Error(String(e));
    const detail =
      err.cause instanceof Error
        ? err.cause.message
        : err.message.startsWith("Failed query")
          ? "query failed"
          : err.message.slice(0, 300);
    console.error(`bundle save failed: ${err.constructor.name}: ${detail}`);
    return respond({ ok: false, error: "Something went wrong. Nothing was saved." }, bundleId, 500);
  }
}
