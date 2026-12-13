import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProgrammeCard } from "@/components/learn/ProgrammeCard";
import styles from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import { listProgrammes } from "@/lib/server/learning";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Learn" };

/**
 * Learn (design.md §14, 2026-11-14; Browse moved to /learn/browse 2026-12-13):
 * the learner's programmes and a link to Browse courses. Learners with no
 * programmes go straight to Browse, and old /learn?q=…&topic=… links (and the
 * enrol / interest error returns) are passed on to it.
 */
export default async function LearnPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { ctx, actor } = await requirePage("/learn");
  const [programmes, params] = await Promise.all([listProgrammes(ctx, actor), searchParams]);
  const passOn = new URLSearchParams();
  for (const k of ["q", "topic", "interest", "enrol"]) {
    const v = params[k];
    if (typeof v === "string") passOn.set(k, v);
  }
  if (programmes.length === 0 || passOn.size > 0) {
    const qs = passOn.toString();
    redirect(`/learn/browse${qs ? `?${qs}` : ""}`);
  }

  // TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
  return (
    <div className={page.page}>
      <PageHero art="learn" title="Learn" byline="Your programmes, and every course on offer." />

      <section aria-labelledby="your-programmes" className={page.panel}>
        <div className={page.panelHead}>
          <h2 id="your-programmes" className={page.panelTitle}>
            Your programmes
          </h2>
          <Link href="/learn/browse" className={styles.textLink}>
            Browse courses <span aria-hidden="true">›</span>
          </Link>
        </div>
        <div className={styles.grid}>
          {programmes.map((p) => (
            <ProgrammeCard key={p.enrolmentId} p={p} headingLevel={3} />
          ))}
        </div>
      </section>
    </div>
  );
}
