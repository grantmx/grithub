import { Icon } from "@/components/Icon";
import type { TileTone } from "@/lib/library";
import styles from "./library.module.css";

type Pictured = {
  kind: "document" | "link" | "video";
  title: string;
  thumbnail: string | null;
  tile: { tone: TileTone; label: string };
};

/**
 * A library item's picture, or its type tile (colour, icon, label such as
 * "WORD", and the title) when it has none (design.md §14, 2026-12-15). Fills
 * its positioned 16:9 frame.
 */
export function Picture({ item }: { item: Pictured }) {
  if (item.thumbnail)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small stored JPEG (or a video provider's picture), already 640×360.
      <img
        src={item.thumbnail}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
      />
    );
  return (
    <span className={styles.tile} data-tone={item.tile.tone} aria-hidden="true">
      <Icon
        name={
          item.kind === "link"
            ? "link"
            : item.kind === "video"
              ? "play"
              : "document"
        }
        size={28}
      />
      <span className={styles.tileLabel}>{item.tile.label}</span>
      <span className={styles.tileTitle}>{item.title}</span>
    </span>
  );
}
