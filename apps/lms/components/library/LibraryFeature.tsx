"use client";

import { useState } from "react";
import { recordLibraryPlayAction } from "@/app/admin/library-actions";
import { Icon } from "@/components/Icon";
import ui from "@/components/ui.module.css";
import type { LibraryItem } from "@/lib/server/library";
import { Picture } from "./Picture";
import styles from "./library.module.css";

/**
 * The picture or player at the top of an item's page (design.md §14,
 * 2026-12-16). Videos show their picture and load the player only when
 * pressed (never autoplay before a tap; each play counted). Files and links
 * show their picture; PDFs and images open to view, other files download,
 * and links open, all in a new tab except downloads.
 */
export function LibraryFeature({ item }: { item: LibraryItem }) {
  const [playing, setPlaying] = useState(false);

  if (item.video) {
    return (
      <div className={styles.featureFrame}>
        {playing ? (
          <iframe
            src={item.video.embedSrc}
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
            <Picture item={item} />
            <span className={styles.play}>
              <Icon name="play" size={28} />
            </span>
            <span className={ui.srOnly}>Play {item.title}</span>
          </button>
        )}
      </div>
    );
  }

  const href =
    item.kind === "link"
      ? `/library/${item.id}/open`
      : `/library/${item.id}/${item.viewable ? "view" : "download"}`;
  const newTab = item.kind === "link" || item.viewable;
  return (
    <div className={styles.featureFrame}>
      <a
        href={href}
        className={styles.poster}
        tabIndex={-1}
        aria-hidden="true"
        {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      >
        <Picture item={item} />
      </a>
    </div>
  );
}
