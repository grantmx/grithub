import Link from "next/link";
import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { BundleCard } from "@/components/bundles/BundleCard";
import { PublicShell } from "@/components/course/PublicShell";
import styles from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import { listBundlesOnSale } from "@/lib/server/bundles";
import { getActor, getServerCtx } from "@/lib/server/request";
import { shellState } from "@/lib/server/shell";
import { areaLinks } from "@/lib/shellLinks";

export const metadata: Metadata = { title: "Bundles" };

const PATH = "/learn/courses/bundles";

/**
 * Bundles (/learn/courses/bundles, 2026-12-16): every bundle on sale, so the
 * folder above each bundle page (/learn/courses/bundles/<id>) is a real page.
 * Laid out like the catalogue's Bundles section (the same hero and cards).
 * Public, like the catalogue: signed-in viewers (setup done) get the app
 * shell, everyone else the slim public header.
 */
export default async function BundlesPage() {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  const inApp = actor !== null && actor.setupComplete;
  const bundles = await listBundlesOnSale(ctx);

  // TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
  const view = (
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

  if (!inApp) {
    return (
      <PublicShell signedIn={actor !== null} signInHref={`/signin?next=${encodeURIComponent(PATH)}`}>
        {view}
      </PublicShell>
    );
  }
  const state = await shellState(ctx, actor);
  return (
    <AppShell {...state} area="learner" menuLinks={areaLinks(actor.roles, "learner")}>
      {view}
    </AppShell>
  );
}
