import type { Metadata } from "next";
import page from "@/components/page.module.css";
import { LibraryBrowser } from "@/components/library/LibraryBrowser";
import { PageHero } from "@/components/PageHero";
import { learnerLibrary } from "@/lib/server/library";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Library" };

/**
 * Digital library (Form 5 4.2.7; design.md §14, 2026-12-15): documents,
 * videos and links for everyone signed in, grouped by category.
 */
export default async function LibraryPage() {
  const { ctx, actor } = await requirePage("/library");
  const { categories, items } = await learnerLibrary(ctx, actor);
  return (
    <div className={page.page}>
      <PageHero
        art="library"
        title="Library"
        byline="Documents, videos and links to help you learn. Optional, but useful."
      />
      <LibraryBrowser categories={categories} items={items} />
    </div>
  );
}
