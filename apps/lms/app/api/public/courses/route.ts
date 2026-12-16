import { publicCourseFeed } from "@/lib/publicCourses";
import { listCatalogue } from "@/lib/server/catalogue";
import { getServerCtx } from "@/lib/server/request";

// GET /api/public/courses (2026-12-16): published courses as JSON, for the
// marketing site's program cards. Public (lib/access.ts), like the catalogue
// and course pages it mirrors; signed-out view only, so it never depends on
// who asks and holds no personal data. Shared caches keep it for 5 minutes.
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const ctx = await getServerCtx();
  try {
    const groups = await listCatalogue(ctx, null);
    return Response.json(publicCourseFeed(groups, ctx.config.appUrl), {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
      },
    });
  } catch (e) {
    console.error(`[public-courses] failed: ${(e as Error).message}`);
    return Response.json(
      { error: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
