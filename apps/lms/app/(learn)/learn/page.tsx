import Link from "next/link";
import type { Metadata } from "next";
import { CourseCard } from "@/components/learn/CourseCard";
import { ProgrammeCard } from "@/components/learn/ProgrammeCard";
import styles from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import {
  catalogueTopics,
  filterCatalogue,
  listCatalogue,
} from "@/lib/server/catalogue";
import { listProgrammes } from "@/lib/server/learning";
import { requirePage } from "@/lib/server/page";
import { Alert } from "@/components/Alert";

export const metadata: Metadata = { title: "Learn" };

/** Learn URL keeping the search, for the topic chips. */
function learnHref(q: string, topic: string): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (topic) params.set("topic", topic);
  const qs = params.toString();
  return `/learn${qs ? `?${qs}` : ""}#browse`;
}

/**
 * Learn (design.md §14, 2026-11-14 and 2026-12-03): "Your programmes" first
 * (only when the learner has any), then every published course grouped under
 * topic headings, with "I'm interested" (interest only). Topic chips ("All"
 * first, one at a time) and Home's search (?q=) filter the list; chips are
 * plain links, so it works without JavaScript.
 */
export default async function LearnPage({
  searchParams,
}: {
  searchParams: Promise<{
    interest?: string;
    enrol?: string;
    q?: string;
    topic?: string;
  }>;
}) {
  const { ctx, actor } = await requirePage("/learn");
  const [programmes, catalogue, params] = await Promise.all([
    listProgrammes(ctx, actor),
    listCatalogue(ctx, actor),
    searchParams,
  ]);
  const { interest, enrol } = params;
  const q = (typeof params.q === "string" ? params.q : "").trim().slice(0, 100);
  const topics = catalogueTopics(catalogue);
  // Unknown or stale topic ids fall back to "All".
  const topic = topics.some((t) => t.value === params.topic)
    ? (params.topic as string)
    : "";
  const shown = filterCatalogue(catalogue, { q, topic });
  // Courses already drawn: a course with several topics is under each one.
  const seen = new Set<string>();

  // TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
  return (
    <div className={page.page}>
      <PageHero
        art="learn"
        title="Learn"
        byline="Your programmes, and every course on offer."
      />

      {programmes.length > 0 ? (
        <section aria-labelledby="your-programmes" className={page.panel}>
          <h2 id="your-programmes" className={page.panelTitle}>
            Your programmes
          </h2>
          <div className={styles.grid}>
            {programmes.map((p) => (
              <ProgrammeCard key={p.enrolmentId} p={p} headingLevel={3} />
            ))}
          </div>
        </section>
      ) : null}

      <section aria-labelledby="browse" className={page.panel}>
        <div>
          <h2 id="browse" className={page.panelTitle}>
            Browse courses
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
                    href={learnHref(q, t.value)}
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
            <Link href={learnHref("", topic)} className={styles.textLink}>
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
          shown.map((g) => {
            const headingId = `topic-${g.topic?.id ?? "other"}`;
            return (
              <section key={headingId} aria-labelledby={headingId}>
                <div className={styles.grid}>
                  {g.courses.map((c) => (
                    <CourseCard
                      key={c.id}
                      c={c}
                      // First copy keeps id course-<id> (the interest
                      // button returns to #course-<id>); repeats are scoped.
                      idScope={
                        seen.has(c.id) ? headingId : (seen.add(c.id), undefined)
                      }
                    />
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
