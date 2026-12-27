import type { CSSProperties, ReactNode } from "react";
import page from "../page.module.css";
import ui from "../ui.module.css";
import styles from "./skeleton.module.css";
import clsx from "clsx";
import { ART, type HeroArt } from "../PageHero";

/**
 * Loading skeletons for `loading.tsx` files (design.md §14, 2026-12-04).
 * Each page's loading file composes these pieces to mirror its own layout.
 * Everything is decorative (aria-hidden) except the one "Loading…" status
 * that SkeletonPage announces to screen readers.
 */

type Size = "text" | "small" | "heading" | "lead" | "title";
type Width = number | string;

const w = (width: Width): string =>
  typeof width === "number" ? `${width}%` : width;

/** One grey block. Width: a number is a percentage, a string any CSS length. */
export function Sk({
  width = 100,
  height,
  size,
  shape,
  style,
}: {
  width?: Width;
  height?: string;
  /** Height matched to a type token (text line, heading, title…). */
  size?: Size;
  shape?: "round" | "pill";
  style?: CSSProperties;
}) {
  const cls = [
    styles.block,
    size ? styles[size] : "",
    shape ? styles[shape] : "",
  ].join(" ");
  return (
    <span
      className={cls}
      style={{ width: w(width), ...(height ? { height } : {}), ...style }}
    />
  );
}

/** Root of every loading file: announces "Loading…" once, hides the blocks. */
export function SkeletonPage({
  children,
  label = "Loading",
  className = page.page,
  ownPanels = false,
}: {
  children: ReactNode;
  label?: string;
  /** The page draws its own panels (data-own-panels): the shell drops its single panel. */
  ownPanels?: boolean;
  /** Layout of the blocks (default: the learner page column). */
  className?: string;
}) {
  return (
    <div aria-busy="true" data-own-panels={ownPanels ? "" : undefined}>
      <p role="status" className={ui.srOnly}>
        {label}…
      </p>
      <div className={className} aria-hidden="true">
        {children}
      </div>
    </div>
  );
}

/** Learner hero: optional crumb, title, byline, actions, art placeholder. */
export function SkHero({
  art,
  crumb = false,
  titleWidth = 45,
  bylineLines = 1,
  actions = 0,
}: {
  /** The page's PageHero art, so the placeholder is the same shape. Leave out on the Dashboard (its own photo). */
  art?: HeroArt;
  crumb?: boolean;
  titleWidth?: Width;
  bylineLines?: number;
  /** Number of button placeholders under the byline. */
  actions?: number;
}) {
  return (
    <div className={page.hero}>
      <div className={page.heroText}>
        {crumb ? <Sk size="small" width={30} /> : null}
        <Sk size="title" width={titleWidth} />
        {Array.from({ length: bylineLines }, (_, i) => (
          <Sk key={i} size="lead" width={i === bylineLines - 1 ? 60 : 85} />
        ))}
        {actions > 0 ? (
          <div className={page.heroActions}>
            {Array.from({ length: actions }, (_, i) => (
              <Sk key={i} width="14rem" height="4.4rem" />
            ))}
          </div>
        ) : null}
      </div>
      <div className={page.heroArt}>
        <span
          className={clsx(styles.block, styles.art)}
          style={{
            aspectRatio: art ? `${ART[art].width} / ${ART[art].height}` : "8 / 5",
          }}
        />
      </div>
    </div>
  );
}

/** Staff/admin page head: a title and an optional intro line, no panel. */
export function SkTitle({
  titleWidth = 35,
  lines = 1,
  crumb = false,
}: {
  titleWidth?: Width;
  lines?: number;
  crumb?: boolean;
}) {
  return (
    <div className={styles.stack}>
      {crumb ? <Sk size="small" width={25} /> : null}
      <Sk size="heading" width={titleWidth} height="3.2rem" />
      {Array.from({ length: lines }, (_, i) => (
        <Sk key={i} width={i === lines - 1 ? 55 : 80} size="text" />
      ))}
    </div>
  );
}

/** A white panel with an optional heading and an optional action on the right. */
export function SkPanel({
  title = true,
  titleWidth = 30,
  action = false,
  children,
}: {
  title?: boolean;
  titleWidth?: Width;
  action?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={page.panel}>
      {title || action ? (
        <div className={styles.spread}>
          {title ? <Sk size="heading" width={titleWidth} /> : <span />}
          {action ? <Sk width="14rem" height="4.4rem" /> : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** Paragraph lines; the last one is shorter. */
export function SkLines({
  count = 3,
  size = "text",
}: {
  count?: number;
  size?: Size;
}) {
  return (
    <div className={styles.stack}>
      {Array.from({ length: count }, (_, i) => (
        <Sk key={i} size={size} width={i === count - 1 ? 60 : 95 - (i % 3) * 5} />
      ))}
    </div>
  );
}

/** List rows: optional leading icon/tile, title + meta, optional trailing text/button. */
export function SkRows({
  count = 3,
  lead = "icon",
  meta = true,
  trail = "text",
}: {
  count?: number;
  lead?: "icon" | "tile" | "none";
  meta?: boolean;
  trail?: "text" | "button" | "none";
}) {
  return (
    <div className={styles.rows}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={styles.listRow}>
          {lead === "icon" ? (
            <Sk width="2.4rem" height="2.4rem" shape="round" />
          ) : lead === "tile" ? (
            <Sk width="4.8rem" height="4.8rem" />
          ) : null}
          <div className={clsx(styles.stack, styles.grow)}>
            <Sk size="text" width={70 - (i % 3) * 10} />
            {meta ? <Sk size="small" width={40 - (i % 2) * 10} /> : null}
          </div>
          {trail === "text" ? (
            <Sk size="small" width="8rem" />
          ) : trail === "button" ? (
            <Sk width="11rem" height="4.4rem" />
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** A grid of cards: optional image area, title, lines, optional progress bar and button. */
export function SkCards({
  count = 3,
  image = false,
  lines = 2,
  progress = false,
  button = true,
}: {
  count?: number;
  image?: boolean;
  lines?: number;
  progress?: boolean;
  button?: boolean;
}) {
  return (
    <div className={styles.grid}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={styles.card}>
          {image ? <Sk height="14rem" /> : null}
          <Sk size="heading" width={75} />
          <SkLines count={lines} size="small" />
          {progress ? <Sk height="0.8rem" shape="pill" /> : null}
          {button ? <Sk width="12rem" height="4.4rem" /> : null}
        </div>
      ))}
    </div>
  );
}

/** A row of chips (topic filters, tabs). */
export function SkChips({ count = 5 }: { count?: number }) {
  return (
    <div className={styles.chips}>
      {Array.from({ length: count }, (_, i) => (
        <Sk key={i} width={`${8 + (i % 3) * 2}rem`} height="3.6rem" shape="pill" />
      ))}
    </div>
  );
}

/** Form fields: label + input (or a taller textarea), then a submit button. */
export function SkForm({
  fields = 3,
  textarea = false,
  button = true,
}: {
  fields?: number;
  /** Make the last field a textarea. */
  textarea?: boolean;
  button?: boolean;
}) {
  return (
    <div className={styles.stack} style={{ gap: "var(--space-4)" }}>
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className={styles.field}>
          <Sk size="small" width={`${10 + (i % 3) * 4}rem`} />
          <Sk
            height={textarea && i === fields - 1 ? "14rem" : "4.4rem"}
            style={{ maxWidth: "56rem" }}
          />
        </div>
      ))}
      {button ? <Sk width="14rem" height="4.4rem" /> : null}
    </div>
  );
}

/** A table: a header row and body rows with `cols` columns. */
export function SkTable({
  rows = 6,
  cols = 4,
}: {
  rows?: number;
  cols?: number;
}) {
  const grid = { gridTemplateColumns: `2fr repeat(${cols - 1}, 1fr)` };
  return (
    <div className={styles.table}>
      <div className={clsx(styles.tableRow, styles.tableHead)} style={grid}>
        {Array.from({ length: cols }, (_, c) => (
          <Sk key={c} size="small" width={c === 0 ? 50 : 60} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className={styles.tableRow} style={grid}>
          {Array.from({ length: cols }, (_, c) => (
            <Sk key={c} size="text" width={c === 0 ? 80 - (r % 3) * 10 : 55} />
          ))}
        </div>
      ))}
    </div>
  );
}
