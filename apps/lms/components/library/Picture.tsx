import { Icon } from "@/components/Icon";
import type { IconName } from "@/components/icons.generated";
import type { TileTone } from "@/lib/library";
import { BRAND_MARKS } from "./brandMarks";
import styles from "./library.module.css";

type Pictured = {
  kind: "document" | "link" | "video";
  title: string;
  thumbnail: string | null;
  tile: { tone: TileTone; label: string };
};

/** Material Symbols icon for tones without a brand mark. */
const TONE_ICON: Record<TileTone, IconName> = {
  pdf: "pdf",
  word: "document",
  powerpoint: "document",
  excel: "document",
  image: "image",
  zip: "zip",
  link: "link",
  video: "play",
};

/**
 * A library item's picture, or its type tile when it has none: the type's
 * colour with one large centred icon, the Google Docs/Sheets/Slides mark for
 * Word/Excel/PowerPoint files (design.md §14, 2026-12-15). No label or title:
 * the title is shown beside the picture. Fills its positioned 16:9 frame.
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
  const mark = BRAND_MARKS[item.tile.tone];
  return (
    <span className={styles.tile} data-tone={item.tile.tone} aria-hidden="true">
      {mark ? (
        <svg viewBox="0 0 24 24" fill="currentColor" focusable="false">
          <path d={mark} />
        </svg>
      ) : (
        <Icon name={TONE_ICON[item.tile.tone]} />
      )}
    </span>
  );
}
