import type { Metadata } from "next";
import { CourseCard } from "@/components/learn/CourseCard";
import { ProgrammeCard } from "@/components/learn/ProgrammeCard";
import styles from "@/components/learn/learn.module.css";
import ui from "@/components/ui.module.css";
import { listCatalogue } from "@/lib/server/catalogue";
import { listProgrammes } from "@/lib/server/learning";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Learn" };

/**
 * Learn (design.md §14, 2026-11-14): "Your programmes" first (only when the
 * learner has any; Home shows the same cards), then every published course
 * grouped under topic headings, with "I'm interested". Interest only.
 */
export default async function LearnPage({
  searchParams,
}: {
  searchParams: Promise<{ interest?: string }>;
}) {
  const { ctx, actor } = await requirePage("/learn");
  const [programmes, catalogue, { interest }] = await Promise.all([
    listProgrammes(ctx, actor),
    listCatalogue(ctx, actor),
    searchParams,
  ]);

  // TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
  return (
    <div className={styles.stack}>
      <h1 className={`${styles.pageTitle} ${ui.display}`}>Learn</h1>

      {programmes.length > 0 ? (
        <section aria-labelledby="your-programmes" className={styles.stack}>
          <h2 id="your-programmes" className={styles.cardTitle}>
            Your programmes
          </h2>
          <div className={styles.grid}>
            {programmes.map((p) => (
              <ProgrammeCard key={p.enrolmentId} p={p} headingLevel={3} />
            ))}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="browse" className={styles.stack}>
        <div>
          <h2 id="browse" className={styles.cardTitle}>
            Browse courses
          </h2>
          <p className={styles.muted}>
            Tap &ldquo;I&apos;m interested&rdquo; and we&apos;ll be in touch
            when the next intake opens.
          </p>
        </div>
        {interest === "error" ? (
          <p className={ui.bannerError} role="alert">
            We couldn&apos;t save that. The course may have closed. Please try
            again.
          </p>
        ) : null}
        {catalogue.length === 0 ? (
          <p className={styles.muted}>No other courses are open right now.</p>
        ) : (
          catalogue.map((g) => {
            const headingId = `topic-${g.topic?.id ?? "other"}`;
            return (
              <section key={headingId} aria-labelledby={headingId}>
                <h3 id={headingId} className={styles.topicHeading}>
                  {g.topic?.name ?? "Other courses"}
                </h3>
                <div className={styles.grid}>
                  {g.courses.map((c) => (
                    <CourseCard key={c.id} c={c} />
                  ))}
                </div>
              </section>
            );
          })
        )}
      </section>
    </div>
  );
}
