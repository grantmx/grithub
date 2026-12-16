import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Alert } from "@/components/Alert";
import page from "@/components/page.module.css";
import ui from "@/components/ui.module.css";
import { PageHero } from "@/components/PageHero";
import { Actions, LibraryCard } from "@/components/library/LibraryBrowser";
import { LibraryFeature } from "@/components/library/LibraryFeature";
import { LibraryShell } from "@/components/library/LibraryShell";
import styles from "@/components/library/library.module.css";
import { shareMetadata } from "@/lib/seo";
import { isUuid } from "@/lib/server/input";
import { LibraryError, libraryResource } from "@/lib/server/library";
import { getActor, getServerCtx } from "@/lib/server/request";

type Params = { params: Promise<{ resourceId: string }> };

/** The item for this request (shared by the metadata and the page); null = 404. */
const load = cache(async (id: string) => {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  try {
    return { ctx, actor, data: await libraryResource(ctx, actor, id) };
  } catch (e) {
    if (e instanceof LibraryError) return { ctx, actor, data: null };
    throw e;
  }
});

const DESCRIPTION_MAX = 200;
const short = (text: string) =>
  text.length > DESCRIPTION_MAX
    ? `${text.slice(0, DESCRIPTION_MAX - 1).trimEnd()}…`
    : text;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { resourceId } = await params;
  if (!isUuid(resourceId)) return { title: "Library" };
  const { ctx, data } = await load(resourceId);
  if (!data) return { title: "Library" };
  const { item, published } = data;
  const description = item.description
    ? short(item.description.replace(/\s+/g, " ").trim())
    : `${item.meta} from the GRIT Hub Learning library.`;
  return {
    title: item.title,
    description,
    // Public and in search (design.md §14, 2026-12-16); hidden items never.
    robots: published
      ? { index: true, follow: true }
      : { index: false, follow: false },
    ...shareMetadata({
      appUrl: ctx.config.appUrl,
      path: `/library/${item.id}`,
      title: item.title,
      description,
      image: item.thumbnail ? { path: item.thumbnail, alt: "" } : null,
    }),
  };
}

/**
 * A library item's own page (design.md §14, 2026-12-16): public, so its link
 * can be shared. Breadcrumb (Library › Category), the picture or video player
 * on top, title, type and size, the full description, the item's actions,
 * then more from the same category. Signed-in viewers get the app shell,
 * visitors the slim public header.
 */
export default async function LibraryItemPage({ params }: Params) {
  const { resourceId } = await params;
  if (!isUuid(resourceId)) notFound();
  const { ctx, actor, data } = await load(resourceId);
  if (!data) notFound();
  const { item, published, category, related } = data;

  return (
    <LibraryShell ctx={ctx} actor={actor} here={`/library/${item.id}`}>
      <div className={page.page}>
        <PageHero
          art="library"
          title={item.title}
          byline={item.meta}
          crumb={
            <>
              <Link href="/library" className={styles.crumbLink}>
                Library
              </Link>{" "}
              ›{" "}
              <Link
                href={`/library#lib-${category.id}`}
                className={styles.crumbLink}
              >
                {category.name}
              </Link>
            </>
          }
        />

        {published ? null : (
          // TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
          <Alert tone="info">
            This item is hidden. Only library staff can see this page.
          </Alert>
        )}

        <section className={page.panel} aria-label={item.title}>
          <LibraryFeature item={item} />
          <div className={styles.resourceBody}>
            {item.description ? (
              <p className={styles.fullText}>{item.description}</p>
            ) : null}
            {item.kind === "video" ? null : (
              <div className={styles.cardActions}>
                <Actions item={item} />
              </div>
            )}
          </div>
        </section>

        {related.length > 0 ? (
          <section className={page.panel} aria-labelledby="lib-more">
            <h2 id="lib-more" className={page.panelTitle}>
              More in {category.name}
            </h2>
            <ul className={styles.cards}>
              {related.map((r) => (
                <li key={r.id}>
                  <LibraryCard item={r} />
                </li>
              ))}
            </ul>
            <p className={ui.muted}>
              <Link
                href={`/library#lib-${category.id}`}
                className={styles.crumbLink}
              >
                See all in {category.name}
              </Link>
            </p>
          </section>
        ) : null}
      </div>
    </LibraryShell>
  );
}
