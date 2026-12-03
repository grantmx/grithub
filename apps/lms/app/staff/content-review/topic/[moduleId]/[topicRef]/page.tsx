import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewPageView } from "@/components/review/ReviewPageView";
import { ReviewError, reviewTopic } from "@/lib/server/contentReview";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Review assessment questions" };

/** Assessment-bank questions of one curriculum topic (design.md §14, 2026-12-03). */
export default async function ReviewTopicPage({
  params,
  searchParams,
}: {
  params: Promise<{ moduleId: string; topicRef: string }>;
  searchParams: Promise<{ as?: string; done?: string; error?: string }>;
}) {
  const { moduleId, topicRef } = await params;
  const sp = await searchParams;
  const topic = decodeURIComponent(topicRef);
  const path = `/staff/content-review/topic/${moduleId}/${encodeURIComponent(topic)}`;
  const { ctx, actor } = await requirePage(path);
  let page;
  try {
    page = await reviewTopic(ctx, actor, moduleId, topic);
  } catch (e) {
    if (e instanceof ReviewError) notFound();
    throw e;
  }
  return <ReviewPageView page={page} actor={actor} as={sp.as} path={path} done={sp.done} error={sp.error} />;
}
