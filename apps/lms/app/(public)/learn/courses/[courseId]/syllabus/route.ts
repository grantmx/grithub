import { coursePath } from "@/lib/courseOffer";
import { getPublicCourse } from "@/lib/server/coursePublic";
import { isUuid } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";
import { syllabusFor } from "@/lib/server/syllabusPdf";

/**
 * GET /learn/courses/:courseId/syllabus (ADR-023): the course syllabus PDF. Public
 * for published courses, like the course page; drafts only for publishers.
 * Generated on demand, cached per course version.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ courseId: string }> }): Promise<Response> {
  const { courseId } = await params;
  if (!isUuid(courseId)) return new Response("Not found", { status: 404 });
  const ctx = await getServerCtx();
  const c = await getPublicCourse(ctx, courseId, await getActor(ctx));
  if (!c) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const pdf = await syllabusFor(c, `${ctx.config.appUrl}${coursePath(c.id)}`);
  const slug = c.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "course";
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.byteLength),
      "Content-Disposition": `attachment; filename="${slug}-syllabus.pdf"`,
      "Cache-Control": c.listed ? "public, max-age=300" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
