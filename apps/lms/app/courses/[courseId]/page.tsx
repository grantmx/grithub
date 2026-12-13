import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { CoursePageView } from "@/components/course/CoursePageView";
import { PublicShell } from "@/components/course/PublicShell";
import { coursePath } from "@/lib/courseOffer";
import { getPublicCourse } from "@/lib/server/coursePublic";
import { BUY_MESSAGES, type BuyProblem } from "@/lib/server/orders";
import { isUuid } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";
import { shellState } from "@/lib/server/shell";
import { areaLinks } from "@/lib/shellLinks";
import { fileSize, syllabusFor } from "@/lib/server/syllabusPdf";

type Params = { params: Promise<{ courseId: string }> };
type Search = { searchParams: Promise<{ buy?: string | string[] }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { courseId } = await params;
  if (!isUuid(courseId)) return { title: "Course" };
  const ctx = await getServerCtx();
  const c = await getPublicCourse(ctx, courseId, await getActor(ctx));
  if (!c) return { title: "Course" };
  return {
    title: c.title,
    description: c.subtitle ?? c.summary ?? undefined,
    // Drafts previewed by publishers are never indexed.
    robots: c.listed ? undefined : { index: false, follow: false },
  };
}

/**
 * Course page (L30; ADR-023; design.md §14, 2026-12-06). Public: anyone may
 * read a published course. Signed-in viewers (setup done) get the app shell;
 * everyone else the slim public header.
 */
export default async function CoursePage({ params, searchParams }: Params & Search) {
  const { courseId } = await params;
  const { buy } = await searchParams;
  // Only known codes are shown, never text from the address bar.
  const buyError = typeof buy === "string" && Object.hasOwn(BUY_MESSAGES, buy) ? BUY_MESSAGES[buy as BuyProblem] : null;
  if (!isUuid(courseId)) notFound();
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  const c = await getPublicCourse(ctx, courseId, actor);
  if (!c) notFound();

  const pdf = await syllabusFor(c, `${ctx.config.appUrl}${coursePath(c.id)}`);
  const syllabus = { href: `${coursePath(c.id)}/syllabus`, label: `PDF, ${fileSize(pdf.byteLength)}` };
  const inApp = actor !== null && actor.setupComplete;
  const view = <CoursePageView c={c} syllabus={syllabus} learnCrumb={inApp} buyError={buyError} />;

  if (!inApp) {
    return (
      <PublicShell signInHref={`/signin?next=${encodeURIComponent(coursePath(c.id))}`}>{view}</PublicShell>
    );
  }
  const state = await shellState(ctx, actor);
  return (
    <AppShell {...state} area="learner" menuLinks={areaLinks(actor.roles, "learner")}>
      {view}
    </AppShell>
  );
}
