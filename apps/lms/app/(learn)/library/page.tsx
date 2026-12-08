import Link from "next/link";
import type { Metadata } from "next";
import { Icon } from "@/components/Icon";
import styles from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import { listLibrary } from "@/lib/server/learning";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Library" };

/** Digital library (Form 5 4.2.7): supplementary resources per programme. */
export default async function LibraryPage() {
  const { ctx, actor } = await requirePage("/library");
  const programmes = await listLibrary(ctx, actor);
  return (
    <div className={page.page}>
      <PageHero
        art="library"
        title="Library"
        byline="Extra reading and resources for your programmes. Optional, but useful."
      />
      {programmes.length === 0 ? (
        <section className={page.panel} aria-label="Resources">
          <p className={styles.muted}>Nothing here yet.</p>
        </section>
      ) : null}
      {programmes.map((p) => (
        <section
          key={p.id}
          className={page.panel}
          aria-labelledby={`lib-${p.id}`}
        >
          <h2 id={`lib-${p.id}`} className={styles.cardTitle}>
            {p.title}
          </h2>
          {p.resources.length === 0 ? (
            <p className={styles.muted}>No resources yet.</p>
          ) : (
            <ul className={styles.list}>
              {p.resources.map((r) => (
                <li key={r.id} className={styles.listItem}>
                  <Icon name={r.kind === "link" ? "link" : "document"} />
                  <span>
                    {r.url ? (
                      <Link
                        href={r.url}
                        className={styles.textLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {r.title}
                        <span className={styles.srOnly}>
                          {" "}
                          (opens in a new tab)
                        </span>
                      </Link>
                    ) : (
                      r.title
                    )}
                    {r.description ? (
                      <span className={styles.muted}> · {r.description}</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
