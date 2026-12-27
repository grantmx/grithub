import Link from "next/link";
import type { Metadata } from "next";
import { CourseCard } from "@/components/learn/CourseCard";
import { BundleCard } from "@/components/bundles/BundleCard";
import { listBundlesOnSale } from "@/lib/server/bundles";
import styles from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import {
  catalogueTopics,
  filterCatalogue,
  listCatalogue,
  uniqueCourses,
} from "@/lib/server/catalogue";
import { AppShell } from "@/components/AppShell";
import { PublicShell } from "@/components/course/PublicShell";
import { getActor, getServerCtx } from "@/lib/server/request";
import { shellState } from "@/lib/server/shell";
import { areaLinks } from "@/lib/shellLinks";
import { Alert } from "@/components/Alert";

export const metadata: Metadata = { title: "Browse courses" };

/** Catalogue URL keeping the search, for the topic chips. */
function browseHref(q: string, topic: string): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (topic) params.set("topic", topic);
  const qs = params.toString();
  return `/learn/courses${qs ? `?${qs}` : ""}`;
}

/**
 * Browse courses, the catalogue (design.md §14, 2026-12-13; moved off Learn's
 * #browse section; at /learn/courses since 2026-12-16, was /learn/browse): every published course once, in one wrapping grid, with
 * "I'm interested" or Enrol. Topic chips ("All" first, one at a time) and
 * Home's search (?q=) filter the list; chips are plain links, so it works
 * without JavaScript.
 *
 * Public since 2026-12-15 (design.md §14): signed-in viewers (setup done) get
 * the app shell, everyone else the slim public header, as on course pages.
 */
export default async function BrowsePage({
  searchParams,
}: {
  searchParams: Promise<{
    interest?: string;
    enrol?: string;
    q?: string;
    topic?: string;
  }>;
}) {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  const inApp = actor !== null && actor.setupComplete;
  const [catalogue, bundles, params] = await Promise.all([
    listCatalogue(ctx, inApp ? actor : null),
    listBundlesOnSale(ctx),
    searchParams,
  ]);
  const { interest, enrol } = params;
  const q = (typeof params.q === "string" ? params.q : "").trim().slice(0, 100);
  const topics = catalogueTopics(catalogue);
  // Unknown or stale topic ids fall back to "All".
  const topic = topics.some((t) => t.value === params.topic)
    ? (params.topic as string)
    : "";
  // One wrapping grid, each course once (design.md §14, 2026-12-13).
  const shown = uniqueCourses(filterCatalogue(catalogue, { q, topic }));

  // Bundles under the courses, on "All" with no search (design.md §14,
  // 2026-12-13; moved below the courses 2026-12-16).
  const showBundles = bundles.length > 0 && !topic && !q;

  // TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
  const view = (
    <div className={page.page}>
      <PageHero
        art="learn"
        title="Browse courses"
        byline="Every course on offer."
      />

      <section aria-labelledby="browse" className={page.panel}>
        <div>
          <h2 id="browse" className={page.panelTitle}>
            Courses
          </h2>
          <p className={styles.muted}>
            Enrol in a free short course and start right away, or tap
            &ldquo;I&apos;m interested&rdquo; and we&apos;ll be in touch when
            the next intake opens.
          </p>
        </div>
        {interest === "error" ? (
          <Alert tone="error" role="alert">
            We couldn&apos;t save that. The course may have closed. Please try
            again.
          </Alert>
        ) : null}
        {enrol === "error" ? (
          // TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
          <Alert tone="error" role="alert">
            We couldn&apos;t enrol you. The course may have closed or isn&apos;t
            open for enrolment yet.
          </Alert>
        ) : null}
        {topics.length > 1 ? (
          <nav aria-label="Topics">
            <ul className={styles.chips}>
              {[{ value: "", name: "All" }, ...topics].map((t) => (
                <li key={t.value || "all"}>
                  <Link
                    href={browseHref(q, t.value)}
                    className={
                      t.value === topic ? styles.chipActive : styles.chip
                    }
                    aria-current={t.value === topic ? "true" : undefined}
                  >
                    {t.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        {q ? (
          <p className={styles.muted}>
            Courses matching &ldquo;{q}&rdquo; ·{" "}
            <Link href={browseHref("", topic)} className={styles.textLink}>
              Clear search
            </Link>
          </p>
        ) : null}
        {catalogue.length === 0 ? (
          <p className={styles.muted}>No other courses are open right now.</p>
        ) : shown.length === 0 ? (
          <p className={styles.muted}>
            No courses match. Try another word or topic.
          </p>
        ) : (
          <div className={styles.grid}>
            {shown.map((c) => (
              <CourseCard key={c.id} c={c} signedIn={inApp} />
            ))}
          </div>
        )}
      </section>

      {showBundles ? (
        <section aria-labelledby="bundles" className={page.panel}>
          <div className={page.panelHead}>
            <h2 id="bundles" className={page.panelTitle}>
              Bundles
            </h2>
            <Link href="/learn/courses/bundles" className={styles.textLink}>
              All bundles <span aria-hidden="true">›</span>
            </Link>
          </div>
          <div className={styles.grid}>
            {bundles.map((b) => (
              <BundleCard key={b.id} b={b} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );

  if (!inApp) {
    const here = browseHref(q, topic);
    return <PublicShell signedIn={actor !== null} signInHref={`/signin?next=${encodeURIComponent(here)}`}>{view}</PublicShell>;
  }
  const state = await shellState(ctx, actor);
  return (
    <AppShell {...state} area="learner" menuLinks={areaLinks(actor.roles, "learner")}>
      {view}
    </AppShell>
  );
}
