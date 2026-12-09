import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewPageView, viewerFor } from "@/components/review/ReviewPageView";
import { ReviewError, nextToReview, reviewSection } from "@/lib/server/contentReview";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Review lesson" };

/** One lesson: its text and section-check questions (design.md §14, 2026-12-03). */
export default async function ReviewSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ sectionId: string }>;
  searchParams: Promise<{ as?: string; done?: string; error?: string; item?: string }>;
}) {
  const { sectionId } = await params;
  const sp = await searchParams;
  const path = `/staff/content-review/section/${sectionId}`;
  const { ctx, actor } = await requirePage(path);
  const stage = viewerFor(actor, sp.as).stage;
  let page;
  let next;
  try {
    // The next page waiting for this reviewer loads alongside (design.md §14, 2026-12-09).
    [page, next] = await Promise.all([reviewSection(ctx, actor, sectionId), stage ? nextToReview(ctx, actor, stage, path) : null]);
  } catch (e) {
    if (e instanceof ReviewError) notFound();
    throw e;
  }
  return <ReviewPageView page={page} actor={actor} as={sp.as} path={path} done={sp.done} error={sp.error} next={next} approvedItem={sp.item} />;
}
