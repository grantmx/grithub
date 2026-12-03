import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewPageView } from "@/components/review/ReviewPageView";
import { ReviewError, reviewSection } from "@/lib/server/contentReview";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Review lesson" };

/** One lesson: its text and section-check questions (design.md §14, 2026-12-03). */
export default async function ReviewSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ sectionId: string }>;
  searchParams: Promise<{ as?: string; done?: string; error?: string }>;
}) {
  const { sectionId } = await params;
  const sp = await searchParams;
  const path = `/staff/content-review/section/${sectionId}`;
  const { ctx, actor } = await requirePage(path);
  let page;
  try {
    page = await reviewSection(ctx, actor, sectionId);
  } catch (e) {
    if (e instanceof ReviewError) notFound();
    throw e;
  }
  return <ReviewPageView page={page} actor={actor} as={sp.as} path={path} done={sp.done} error={sp.error} />;
}
