/**
 * Pure Markdown-subset parsing and checks for section text (no React, no CSS),
 * shared by the renderer (lib/markdown.tsx) and the content importer.
 */

export type MarkdownIssue = { line: number; message: string };

export const CALLOUTS = {
  NOTE: "Note",
  TIP: "Tip",
  IMPORTANT: "Important",
  WARNING: "Warning",
  CAUTION: "Caution",
} as const;
export type CalloutKind = keyof typeof CALLOUTS;

export type Block =
  | { type: "heading"; level: 2 | 3 | 4; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "code"; lang: string; code: string }
  | { type: "image"; alt: string; src: string; line: number }
  | { type: "callout"; kind: CalloutKind; lines: string[] }
  | { type: "quote"; lines: string[] }
  | {
      type: "table";
      align: TableAlign[];
      header: string[];
      rows: string[][];
    }
  | { type: "rule" };

export type TableAlign = "left" | "center" | "right" | null;

const TABLE_SEPARATOR = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

/** Split a `| a | b |` row into trimmed cells (`\|` is a literal bar). */
export function tableCells(line: string): string[] {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
  return row.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
}

/** A GFM table starts with a row containing `|`, then a `|---|---|` line. */
function isTableStart(lines: string[], i: number): boolean {
  const head = lines[i];
  const sep = lines[i + 1];
  return (
    head !== undefined &&
    sep !== undefined &&
    head.includes("|") &&
    sep.includes("-") &&
    TABLE_SEPARATOR.test(sep) &&
    tableCells(head).length === tableCells(sep).length
  );
}

const IMAGE_LINE = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)\s*$/;

/** Allow only https, same-site relative and mailto URLs. */
export function safeUrl(url: string, { images = false } = {}): string | null {
  const u = url.trim();
  if (u.startsWith("/") && !u.startsWith("//")) return u;
  if (/^https:\/\//i.test(u)) return u;
  if (!images && /^mailto:[^\s]+$/i.test(u)) return u;
  return null;
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trim() === "") {
      i++;
      continue;
    }
    const fence = line.match(/^```\s*([\w-]*)\s*$/);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i]!))
        code.push(lines[i++]!);
      i++; // closing fence (or end of input)
      blocks.push({
        type: "code",
        lang: fence[1] ?? "",
        code: code.join("\n"),
      });
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const level = Math.min(4, Math.max(2, heading[1]!.length)) as 2 | 3 | 4;
      blocks.push({ type: "heading", level, text: heading[2]! });
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
      blocks.push({ type: "rule" });
      i++;
      continue;
    }
    if (isTableStart(lines, i)) {
      const header = tableCells(line);
      const align: TableAlign[] = tableCells(lines[i + 1]!).map((c) =>
        c.startsWith(":") && c.endsWith(":")
          ? "center"
          : c.endsWith(":")
            ? "right"
            : c.startsWith(":")
              ? "left"
              : null,
      );
      i += 2;
      const rows: string[][] = [];
      while (
        i < lines.length &&
        lines[i]!.trim() !== "" &&
        lines[i]!.includes("|")
      ) {
        // Pad or trim each row to the header's width (GFM rule).
        const cells = tableCells(lines[i]!);
        rows.push(header.map((_, c) => cells[c] ?? ""));
        i++;
      }
      blocks.push({ type: "table", align, header, rows });
      continue;
    }
    const image = line.match(IMAGE_LINE);
    if (image) {
      blocks.push({
        type: "image",
        alt: image[1]!.trim(),
        src: image[2]!,
        line: i + 1,
      });
      i++;
      continue;
    }
    if (line.startsWith(">")) {
      const quoted: string[] = [];
      while (i < lines.length && lines[i]!.startsWith(">")) {
        quoted.push(lines[i]!.replace(/^>\s?/, ""));
        i++;
      }
      const marker = quoted[0]?.match(
        /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i,
      );
      if (marker) {
        blocks.push({
          type: "callout",
          kind: marker[1]!.toUpperCase() as CalloutKind,
          lines: quoted.slice(1),
        });
      } else {
        blocks.push({ type: "quote", lines: quoted });
      }
      continue;
    }
    const listMatch = line.match(/^(\s*)([-*]|\d+[.)])\s+/);
    if (listMatch) {
      const ordered = /\d/.test(listMatch[2]!);
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i]!.match(/^\s*([-*]|\d+[.)])\s+(.*)$/);
        if (!m || /\d/.test(m[1]!) !== ordered) break;
        items.push(m[2]!);
        i++;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() !== "" &&
      !/^(```|#{1,4}\s|>|(\s*([-*]|\d+[.)])\s))/.test(lines[i]!) &&
      !IMAGE_LINE.test(lines[i]!) &&
      !isTableStart(lines, i)
    ) {
      para.push(lines[i]!.trim());
      i++;
    }
    blocks.push({ type: "paragraph", text: para.join(" ") });
  }
  return blocks;
}

/** Author-facing checks (e.g. images without alt text, unsafe links). */
export function validateMarkdown(source: string): MarkdownIssue[] {
  const issues: MarkdownIssue[] = [];
  for (const b of parseMarkdown(source)) {
    if (b.type !== "image") continue;
    if (!b.alt)
      issues.push({
        line: b.line,
        message: "Image is missing alt text (a description).",
      });
    if (!safeUrl(b.src, { images: true }))
      issues.push({
        line: b.line,
        message: "Image URL must be https:// or start with /.",
      });
  }
  return issues;
}

/**
 * Markdown as one line of plain text, for places that show text only: course
 * and bundle card summaries, page summaries and meta descriptions (2026-12-16:
 * summaries pasted with Markdown showed "**" and "#"). Drops images, keeps link
 * text, and removes heading, quote, callout, list and emphasis marks.
 */
export function plainText(source: string): string {
  return source
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*>\s*\[!\w+\]\s*$/gm, "")
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(~~)(.+?)\1/g, "$2")
    .replace(/(^|[^\w*])[*_](?=\S)(.+?)(?<=\S)[*_](?![\w*])/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}
