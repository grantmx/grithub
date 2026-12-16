import type { Metadata } from "next";
import page from "@/components/page.module.css";
import { LibraryBrowser } from "@/components/library/LibraryBrowser";
import { LibraryShell } from "@/components/library/LibraryShell";
import { PageHero } from "@/components/PageHero";
import { shareMetadata } from "@/lib/seo";
import { learnerLibrary } from "@/lib/server/library";
import { getActor, getServerCtx } from "@/lib/server/request";

const BYLINE =
  "Documents, videos and links to help you learn. Optional, but useful.";

export async function generateMetadata(): Promise<Metadata> {
  const ctx = await getServerCtx();
  return {
    title: "Library",
    description: BYLINE,
    // Public and in search since 2026-12-16 (design.md §14).
    robots: { index: true, follow: true },
    ...shareMetadata({
      appUrl: ctx.config.appUrl,
      path: "/library",
      title: "Library",
      description: BYLINE,
      image: null,
    }),
  };
}

/**
 * Digital library (Form 5 4.2.7; design.md §14, 2026-12-15): documents,
 * videos and links, grouped by category. Public since 2026-12-16: anyone
 * may browse it, and each item has its own shareable page.
 */
export default async function LibraryPage() {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  const { categories, items } = await learnerLibrary(ctx, actor);
  return (
    <LibraryShell ctx={ctx} actor={actor} here="/library">
      <div className={page.page}>
        <PageHero art="library" title="Library" byline={BYLINE} />
        <LibraryBrowser categories={categories} items={items} />
      </div>
    </LibraryShell>
  );
}
