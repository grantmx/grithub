import Link from "next/link";
import type { Metadata } from "next";
import { BundleCard } from "@/components/bundles/BundleCard";
import styles from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import { listBundlesOnSale } from "@/lib/server/bundles";
import { getServerCtx } from "@/lib/server/request";

export const metadata: Metadata = { title: "Bundles" };

/**
 * Bundles (/learn/courses/bundles, 2026-12-16): every bundle on sale, so the
 * folder above each bundle page (/learn/courses/bundles/<id>) is a real page.
 * Laid out like the catalogue's Bundles section (the same hero and cards).
 * Public, like the catalogue; the frame is in ../layout.tsx.
 */
export default async function BundlesPage() {
  const ctx = await getServerCtx();
  const bundles = await listBundlesOnSale(ctx);

  // TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
  return (
    <div className={page.page}>
      <PageHero art="learn" title="Bundles" byline="Courses sold together." />

      <section aria-labelledby="bundles" className={page.panel}>
        <h2 id="bundles" className={page.panelTitle}>
          Bundles
        </h2>
        {bundles.length === 0 ? (
          <p className={styles.muted}>
            No bundles are on sale right now.{" "}
            <Link href="/learn/courses" className={styles.textLink}>
              Browse courses
            </Link>
          </p>
        ) : (
          <div className={styles.grid}>
            {bundles.map((b) => (
              <BundleCard key={b.id} b={b} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
