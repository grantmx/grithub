"use client";

import { useId, useMemo, useState } from "react";
import { recordLibraryPlayAction } from "@/app/admin/library-actions";
import { Icon } from "@/components/Icon";
import page from "@/components/page.module.css";
import ui from "@/components/ui.module.css";
import type { LibraryCategory, LibraryItem } from "@/lib/server/library";
import styles from "./library.module.css";

type Filter = "all" | LibraryItem["kind"];

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "document", label: "Documents" },
  { value: "video", label: "Videos" },
  { value: "link", label: "Links" },
];

const OTHER = "other";

/**
 * The learner Library (design.md §14, 2026-12-15): a search box and type
 * chips, then one panel per staff-set category in their order, "Other" last.
 * Videos are thumbnail cards that load the player only when pressed; files
 * get View (PDFs and images) and Download; links open in a new tab.
 */
export function LibraryBrowser({
  categories,
  items,
}: {
  categories: LibraryCategory[];
  items: LibraryItem[];
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const searchId = useId();

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(
      (i) =>
        (filter === "all" || i.kind === filter) &&
        (!q ||
          i.title.toLowerCase().includes(q) ||
          (i.description ?? "").toLowerCase().includes(q) ||
          i.meta.toLowerCase().includes(q)),
    );
  }, [items, query, filter]);

  const known = new Set(categories.map((c) => c.id));
  const groups = [
    ...categories.map((c) => ({
      id: c.id,
      name: c.name,
      items: shown.filter((i) => i.categoryId === c.id),
    })),
    {
      id: OTHER,
      name: "Other",
      items: shown.filter((i) => !i.categoryId || !known.has(i.categoryId)),
    },
  ].filter((g) => g.items.length > 0);
  const filtering = query.trim() !== "" || filter !== "all";

  if (items.length === 0) {
    return (
      <section className={page.panel} aria-label="Resources">
        <p className={ui.muted}>Nothing here yet.</p>
      </section>
    );
  }

  return (
    <>
      <section className={page.panel} aria-label="Find a resource">
        <div className={styles.toolbar}>
          <div className={ui.field}>
            <label className={ui.label} htmlFor={searchId}>
              Search the library
            </label>
            <input
              id={searchId}
              type="search"
              className={ui.input}
              placeholder=" "
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={100}
            />
          </div>
          <div className={ui.chips} role="group" aria-label="Show">
            {FILTERS.map((f) => {
              const count =
                f.value === "all"
                  ? items.length
                  : items.filter((i) => i.kind === f.value).length;
              if (f.value !== "all" && count === 0) return null;
              return (
                <button
                  key={f.value}
                  type="button"
                  className={`${filter === f.value ? ui.chipActive : `${ui.chip} ${styles.chipIdle}`} ${styles.chipButton}`}
                  aria-pressed={filter === f.value}
                  onClick={() => setFilter(f.value)}
                >
                  {f.label} <span className={styles.count}>{count}</span>
                </button>
              );
            })}
          </div>
        </div>
        <p className={ui.srOnly} role="status">
          {filtering
            ? `${shown.length} ${shown.length === 1 ? "resource" : "resources"} found`
            : ""}
        </p>
      </section>

      {groups.length === 0 ? (
        <section className={page.panel} aria-label="Results">
          <p className={ui.muted}>
            Nothing matches{query.trim() ? ` “${query.trim()}”` : ""}.{" "}
            <button
              type="button"
              className={ui.textButton}
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              Show everything
            </button>
          </p>
        </section>
      ) : null}

      {groups.map((g) => {
        const videos = g.items.filter((i) => i.kind === "video");
        const rest = g.items.filter((i) => i.kind !== "video");
        return (
          <section
            key={g.id}
            className={page.panel}
            aria-labelledby={`lib-${g.id}`}
          >
            <h2 id={`lib-${g.id}`} className={page.panelTitle}>
              {g.name}
            </h2>
            {videos.length > 0 ? (
              <ul className={styles.videos}>
                {videos.map((v) => (
                  <li key={v.id}>
                    <VideoCard item={v} />
                  </li>
                ))}
              </ul>
            ) : null}
            {rest.length > 0 ? (
              <ul className={styles.rows}>
                {rest.map((r) => (
                  <li key={r.id} className={styles.row}>
                    {r.kind === "document" ? (
                      <FileRow item={r} />
                    ) : (
                      <LinkRow item={r} />
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </>
  );
}

function FileRow({ item }: { item: LibraryItem }) {
  return (
    <>
      <Icon name="document" />
      <div className={styles.rowText}>
        <span className={styles.rowTitle}>{item.title}</span>
        <span className={styles.meta}>{item.meta}</span>
        {item.description ? (
          <span className={styles.description}>{item.description}</span>
        ) : null}
      </div>
      <div className={styles.rowActions}>
        {item.viewable ? (
          <a
            href={`/library/${item.id}/view`}
            className={styles.action}
            target="_blank"
            rel="noopener noreferrer"
          >
            View
            <span className={ui.srOnly}>
              {" "}
              {item.title} (opens in a new tab)
            </span>
          </a>
        ) : null}
        <a href={`/library/${item.id}/download`} className={styles.action}>
          <Icon name="download" size={18} />
          Download<span className={ui.srOnly}> {item.title}</span>
        </a>
      </div>
    </>
  );
}

function LinkRow({ item }: { item: LibraryItem }) {
  return (
    <>
      <Icon name="link" />
      <div className={styles.rowText}>
        <a
          href={`/library/${item.id}/open`}
          className={styles.rowLink}
          target="_blank"
          rel="noopener noreferrer"
        >
          {item.title}
          <span className={ui.srOnly}> (opens in a new tab)</span>
        </a>
        {item.meta ? <span className={styles.meta}>{item.meta}</span> : null}
        {item.description ? (
          <span className={styles.description}>{item.description}</span>
        ) : null}
      </div>
    </>
  );
}

/** Thumbnail first; YouTube/Vimeo load only after the learner presses play. */
function VideoCard({ item }: { item: LibraryItem }) {
  const [playing, setPlaying] = useState(false);
  const video = item.video!;
  return (
    <div className={styles.video}>
      <div className={styles.frame}>
        {playing ? (
          <iframe
            src={video.embedSrc}
            title={item.title}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button
            type="button"
            className={styles.poster}
            onClick={() => {
              setPlaying(true);
              void recordLibraryPlayAction(item.id);
            }}
          >
            {video.thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- provider thumbnail (i.ytimg.com / i.vimeocdn.com), not optimised by Next.
              <img
                src={video.thumbnailUrl}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : null}
            <span className={styles.play}>
              <Icon name="play" size={28} />
            </span>
            <span className={ui.srOnly}>Play {item.title}</span>
          </button>
        )}
      </div>
      <span className={styles.rowTitle}>{item.title}</span>
      <span className={styles.meta}>{item.meta}</span>
      {item.description ? (
        <span className={styles.description}>{item.description}</span>
      ) : null}
    </div>
  );
}
