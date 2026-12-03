import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewPageView } from "@/components/review/ReviewPageView";
import { ReviewError, reviewBrief } from "@/lib/server/contentReview";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Review practical brief" };

/** A practical brief with its variants, criteria and marking guide (design.md §14, 2026-12-03). */
export default async function ReviewBriefPage({
  params,
  searchParams,
}: {
  params: Promise<{ briefId: string }>;
  searchParams: Promise<{ as?: string; done?: string; error?: string }>;
}) {
  const { briefId } = await params;
  const sp = await searchParams;
  const path = `/staff/content-review/brief/${briefId}`;
  const { ctx, actor } = await requirePage(path);
  let page;
  try {
    page = await reviewBrief(ctx, actor, briefId);
  } catch (e) {
    if (e instanceof ReviewError) notFound();
    throw e;
  }
  return <ReviewPageView page={page} actor={actor} as={sp.as} path={path} done={sp.done} error={sp.error} />;
}
