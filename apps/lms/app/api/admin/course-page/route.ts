import { revalidatePath } from "next/cache";
import { AccessDeniedError } from "@/lib/server/auth";
import { COVER_MAX_BYTES } from "@/lib/server/courseCover";
import { CoursePageError, saveCoursePage } from "@/lib/server/coursePage";
import { isUuid } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * POST /api/admin/course-page (Admin → Courses, ADR-023): save one course's
 * cover image, overview and price (and price note). A route rather than a server action
 * because covers can be up to 4 MB (server actions are capped at 1 MB).
 * Same-origin only; the proxy checks the role (SDP admin or super admin,
 * passkey) and saveCoursePage authorizes again.
 *
 * With JavaScript the form posts with `Accept: application/json` and gets
 * JSON back; without it, a 303 back to Admin → Courses with the outcome.
 */

/** The cover plus the overview and a little form overhead, under Vercel's 4.5 MB cap. */
const MAX_BODY_BYTES = COVER_MAX_BYTES + 300_000;

type Result = { ok: true; message: string } | { ok: false; error: string };

/** Recording Fundisa's welcome (ElevenLabs) can take a while (design.md §14, 2026-12-13). */
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  const ctx = await getServerCtx();
  if (request.headers.get("origin") !== ctx.config.origin) {
    return Response.json({ ok: false, error: "Bad origin." }, { status: 403 });
  }
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
  const respond = (result: Result, courseId: string | null, status = 200) => {
    if (wantsJson) return Response.json(result, { status });
    const params = new URLSearchParams(
      result.ok ? { pageSaved: courseId ?? "" } : { pageError: result.error, course: courseId ?? "" },
    );
    return new Response(null, {
      status: 303,
      headers: {
        Location: courseId ? `/admin/courses/${courseId}/edit?${params}` : `/admin/courses?${params}`,
      },
    });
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
  const courseId = String(form.get("qualificationId") ?? "");
  if (!isUuid(courseId)) return respond({ ok: false, error: "Course not found." }, null, 400);

  const file = form.get("cover");
  const coverFile = file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : null;
  const priceChoice = form.get("price");
  try {
    const { changed } = await saveCoursePage(ctx, actor, {
      qualificationId: courseId,
      overview: String(form.get("overview") ?? ""),
      // Older forms without the field leave the subtitle unchanged.
      subtitle: form.has("subtitle") ? String(form.get("subtitle")) : undefined,
      coverAlt: String(form.get("coverAlt") ?? ""),
      coverFile,
      removeCover: form.get("removeCover") === "1",
      // Older forms without the field leave the setting unchanged.
      codingPartner: form.has("codingPartnerShown") ? form.get("codingPartner") === "1" : undefined,
      // Older forms without the field leave the welcome unchanged.
      welcomeScript: form.has("welcomeScript") ? String(form.get("welcomeScript")) : undefined,
      price:
        priceChoice === "free" || priceChoice === "paid"
          ? { paid: priceChoice === "paid", rand: String(form.get("priceRand") ?? "") }
          : // Accredited programmes: amount and note (design.md §14, 2026-12-13).
            priceChoice === "amount"
            ? { paid: true, rand: String(form.get("priceRand") ?? ""), note: String(form.get("priceNote") ?? "") }
            : undefined,
    });
    if (changed.length > 0) {
      revalidatePath("/admin/courses");
      revalidatePath(`/admin/courses/${courseId}/edit`);
      revalidatePath("/learn");
      revalidatePath("/learn/courses");
      revalidatePath("/");
      revalidatePath(`/courses/${courseId}`);
    }
    return respond({ ok: true, message: changed.length ? "Course page saved." : "Nothing changed." }, courseId);
  } catch (e) {
    if (e instanceof CoursePageError) return respond({ ok: false, error: e.message }, courseId, 400);
    if (e instanceof AccessDeniedError) {
      const error = e.decision.result === "stepup" ? "Add a passkey to make changes." : "You can't change this course.";
      return respond({ ok: false, error }, courseId, 403);
    }
    // Drizzle's "Failed query" message carries the parameters (the overview
    // text), so only the database's own message is logged for those.
    const err = e instanceof Error ? e : new Error(String(e));
    const detail =
      err.cause instanceof Error
        ? err.cause.message
        : err.message.startsWith("Failed query")
          ? "query failed"
          : err.message;
    console.error(`course page save failed: ${err.constructor.name}: ${detail}`);
    return respond({ ok: false, error: "Something went wrong. Nothing was saved." }, courseId, 500);
  }
}
