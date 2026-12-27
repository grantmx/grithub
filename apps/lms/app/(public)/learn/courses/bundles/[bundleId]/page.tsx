import type { Metadata } from "next";
import { plainText } from "@/lib/markdownParse";
import { notFound } from "next/navigation";
import { BundlePageView } from "@/components/bundles/BundlePageView";
import { bundleCoverPath, bundlePath } from "@/lib/bundleOffer";
import { shareMetadata } from "@/lib/seo";
import { getPublicBundle } from "@/lib/server/bundles";
import { isUuid } from "@/lib/server/input";
import { BUY_MESSAGES, type BuyProblem } from "@/lib/server/orders";
import { getActor, getServerCtx } from "@/lib/server/request";

type Params = { params: Promise<{ bundleId: string }> };
type Search = { searchParams: Promise<{ buy?: string | string[] }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { bundleId } = await params;
  if (!isUuid(bundleId)) return { title: "Bundle" };
  const ctx = await getServerCtx();
  const b = await getPublicBundle(ctx, bundleId, await getActor(ctx));
  if (!b) return { title: "Bundle" };
  const description = b.summary ? plainText(b.summary) : undefined;
  return {
    title: b.title,
    description,
    robots: b.listed ? undefined : { index: false, follow: false },
    // Absolute canonical and cover URLs for search and link previews.
    ...shareMetadata({
      appUrl: ctx.config.appUrl,
      path: bundlePath(b.id),
      title: b.title,
      description,
      image: b.cover ? { path: bundleCoverPath(b.id, b.cover.version), alt: b.cover.alt } : null,
    }),
  };
}

/**
 * Bundle page (design.md §14, 2026-12-13). Public while on sale; SDP admins
 * also see drafts as a preview. The frame is in ../../layout.tsx.
 */
export default async function BundlePage({ params, searchParams }: Params & Search) {
  const { bundleId } = await params;
  if (!isUuid(bundleId)) notFound();
  const { buy } = await searchParams;
  // Only known codes are shown, never text from the address bar.
  const buyError = typeof buy === "string" && Object.hasOwn(BUY_MESSAGES, buy) ? BUY_MESSAGES[buy as BuyProblem] : null;
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  const b = await getPublicBundle(ctx, bundleId, actor);
  if (!b) notFound();

  return <BundlePageView b={b} buyError={buyError} />;
}
