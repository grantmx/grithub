"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { DescriptionClamp } from "./DescriptionClamp";
import { Picture } from "./Picture";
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
 * Each card's picture and title open the item's own page, /library/:id
 * (2026-12-16, shareable); files keep View (PDFs and images) and Download,
 * and links Open, as shortcuts. Videos play on the item's page.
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
      items: shown.filter((i) => i.categoryIds.includes(c.id)),
    })),
    {
      id: OTHER,
      name: "Other",
      items: shown.filter((i) => !i.categoryIds.some((c) => known.has(c))),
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

      {groups.map((g) => (
        <section
          key={g.id}
          className={page.panel}
          aria-labelledby={`lib-${g.id}`}
        >
          <h2 id={`lib-${g.id}`} className={page.panelTitle}>
            {g.name}
          </h2>
          <ul className={styles.cards}>
            {g.items.map((item) => (
              <li key={item.id}>
                <LibraryCard item={item} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** An item's own page (shareable). */
export const libraryItemHref = (id: string) => `/library/${id}`;

/** View (PDFs and images) and Download for files, Open for links; nothing for videos. */
export function Actions({ item }: { item: LibraryItem }) {
  if (item.kind === "document")
    return (
      <>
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
      </>
    );
  if (item.kind === "link")
    return (
      <a
        href={`/library/${item.id}/open`}
        className={styles.action}
        target="_blank"
        rel="noopener noreferrer"
      >
        <Icon name="link" size={18} />
        Open
        <span className={ui.srOnly}> {item.title} (opens in a new tab)</span>
      </a>
    );
  return null;
}

/**
 * One library card (design.md §14, 2026-12-15; 2026-12-16): picture on top
 * (16:9), then title, type and size, a 3-line description with Read more, and
 * the shortcuts. The picture and title open the item's page.
 */
export function LibraryCard({ item }: { item: LibraryItem }) {
  const href = libraryItemHref(item.id);
  return (
    <article className={styles.card}>
      <div className={styles.frame}>
        <Link
          href={href}
          className={styles.poster}
          tabIndex={-1}
          aria-hidden="true"
        >
          <Picture item={item} />
          {item.video ? (
            <span className={styles.play}>
              <Icon name="play" size={28} />
            </span>
          ) : null}
        </Link>
      </div>
      <h3 className={styles.cardTitle}>
        <Link href={href} className={styles.cardLink}>
          {item.title}
        </Link>
      </h3>
      <span className={styles.meta}>{item.meta}</span>
      {item.description ? (
        <DescriptionClamp
          title={item.title}
          meta={item.meta}
          text={item.description}
          actions={item.kind === "video" ? undefined : <Actions item={item} />}
        />
      ) : null}
      {item.kind === "video" ? null : (
        <div className={styles.cardActions}>
          <Actions item={item} />
        </div>
      )}
    </article>
  );
}
