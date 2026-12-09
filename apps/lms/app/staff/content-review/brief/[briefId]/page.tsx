import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewPageView, viewerFor } from "@/components/review/ReviewPageView";
import { ReviewError, nextToReview, reviewBrief } from "@/lib/server/contentReview";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Review practical brief" };

/** A practical brief with its variants, criteria and marking guide (design.md §14, 2026-12-03). */
export default async function ReviewBriefPage({
  params,
  searchParams,
}: {
  params: Promise<{ briefId: string }>;
  searchParams: Promise<{ as?: string; done?: string; error?: string; item?: string }>;
}) {
  const { briefId } = await params;
  const sp = await searchParams;
  const path = `/staff/content-review/brief/${briefId}`;
  const { ctx, actor } = await requirePage(path);
  const stage = viewerFor(actor, sp.as).stage;
  let page;
  let next;
  try {
    // The next page waiting for this reviewer loads alongside (design.md §14, 2026-12-09).
    [page, next] = await Promise.all([reviewBrief(ctx, actor, briefId), stage ? nextToReview(ctx, actor, stage, path) : null]);
  } catch (e) {
    if (e instanceof ReviewError) notFound();
    throw e;
  }
  return <ReviewPageView page={page} actor={actor} as={sp.as} path={path} done={sp.done} error={sp.error} next={next} approvedItem={sp.item} />;
}
