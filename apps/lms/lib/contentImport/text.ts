import { createHash } from "node:crypto";
import { parse as parseYaml } from "yaml";
import { parseCsv } from "@/lib/csv";
import { safeUrl, validateMarkdown } from "@/lib/markdownParse";

/**
 * Text helpers for the content importer: front matter, CSV records, review
 * comments and Markdown sanitising. Pure functions with no I/O and NO logging:
 * packages hold assessment questions and answers.
 */

export type Level = "error" | "warning" | "info";
export type Finding = { level: Level; code: string; where: string; message: string };

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Values written as TODO in a package are imported as empty and reported. */
export const isTodo = (v: unknown): boolean => typeof v === "string" && /^\s*TODO\b/i.test(v);

export function splitFrontMatter(source: string): { data: Record<string, unknown> | null; body: string; bodyStartLine: number; error?: string } {
  const text = source.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  if (!text.startsWith("---\n")) return { data: null, body: text, bodyStartLine: 1, error: "no front matter" };
  const end = text.indexOf("\n---", 4);
  if (end < 0) return { data: null, body: text, bodyStartLine: 1, error: "front matter is not closed" };
  const yamlText = text.slice(4, end);
  const afterFence = text.indexOf("\n", end + 1);
  const body = afterFence < 0 ? "" : text.slice(afterFence + 1);
  const bodyStartLine = yamlText.split("\n").length + 3;
  try {
    const data: unknown = parseYaml(yamlText);
    if (!data || typeof data !== "object" || Array.isArray(data)) return { data: null, body, bodyStartLine, error: "front matter is not a mapping" };
    return { data: data as Record<string, unknown>, body, bodyStartLine };
  } catch (e) {
    return { data: null, body, bodyStartLine, error: `front matter is not valid YAML (${e instanceof Error ? e.message.split("\n")[0] : "parse error"})` };
  }
}

export function parseYamlFile(source: string): { data: Record<string, unknown> | null; error?: string } {
  try {
    const data: unknown = parseYaml(source);
    if (!data || typeof data !== "object" || Array.isArray(data)) return { data: null, error: "not a YAML mapping" };
    return { data: data as Record<string, unknown> };
  } catch (e) {
    return { data: null, error: `not valid YAML (${e instanceof Error ? e.message.split("\n")[0] : "parse error"})` };
  }
}

export type CsvRecord = { line: number; values: Record<string, string>; extra: string[] };

/**
 * CSV rows as records keyed by header. Rows with more fields than the header
 * keep the surplus in `extra` (reported by the caller, never dropped silently).
 */
export function csvRecords(source: string): { header: string[]; rows: CsvRecord[] } {
  const all = parseCsv(source);
  const header = (all[0] ?? []).map((h) => h.trim());
  const rows = all.slice(1).map((cells, i) => {
    const values: Record<string, string> = {};
    header.forEach((h, j) => (values[h] = (cells[j] ?? "").trim()));
    return { line: i + 2, values, extra: cells.slice(header.length) };
  });
  return { header, rows };
}

export const asString = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
export const asStringList = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(asString).map((s) => s.trim()).filter(Boolean) : typeof v === "string" && v.trim() ? [v.trim()] : [];
export const splitList = (v: string): string[] => v.split(/[\s,;|]+/).map((s) => s.trim()).filter(Boolean);

// ---------------------------------------------------------------------------
// Markdown: review comments and sanitising
// ---------------------------------------------------------------------------

export type ReviewNote = { line: number; note: string };

const SAFE_HTML_ALLOWLIST = new Set(["br", "kbd", "sub", "sup"]);
// Only inside tags: prose such as "JavaScript: syntax" is fine; links are checked by safeUrl.
const DANGEROUS = /<\s*\/?\s*(script|iframe|object|embed|style|link|meta|form|input|svg|math)\b|<[^>]*\son[a-z]+\s*=|<[^>]*javascript:/i;

/** Replace fenced code blocks and inline code with spaces (same length and lines) so scans skip code. */
function maskCode(body: string): string {
  const lines = body.split("\n");
  let inFence = false;
  const out = lines.map((line) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return " ".repeat(line.length);
    }
    if (inFence) return " ".repeat(line.length);
    return line.replace(/`[^`\n]*`/g, (m) => " ".repeat(m.length));
  });
  return out.join("\n");
}

const lineOf = (text: string, index: number) => text.slice(0, index).split("\n").length;

export type SanitisedBody = {
  /** Learner-facing Markdown: review comments removed. */
  text: string;
  /** <!-- ADDED ... --> comments: content added beyond the source documents. */
  added: ReviewNote[];
  findings: Finding[];
  /** True when the body started with a "# title" heading that was removed (the page shows the title). */
  removedTitleHeading: boolean;
};

/**
 * Prepare a Markdown body for learners. Review comments are removed (ADDED
 * comments become review flags); raw HTML outside code is rejected unless it
 * is on a small allowlist; images need alt text and an https:// or /
 * reference (no embedded data); unsafe links are rejected. Code blocks are
 * kept as-is: the renderer shows them as text, never as HTML.
 */
export function sanitiseBody(body: string, where: string, opts: { title?: string; firstLine?: number } = {}): SanitisedBody {
  const findings: Finding[] = [];
  const offset = (opts.firstLine ?? 1) - 1;
  const masked = maskCode(body);
  const added: ReviewNote[] = [];
  // Comments outside code: collect, then cut from the real text by position.
  const cuts: [number, number][] = [];
  for (const m of masked.matchAll(/<!--[\s\S]*?-->/g)) {
    const start = m.index ?? 0;
    const raw = body.slice(start, start + m[0].length);
    const inner = raw.slice(4, -3).trim();
    const line = lineOf(body, start) + offset;
    const addedMatch = inner.match(/^ADDED\b\s*[-:–]?\s*([\s\S]*)$/);
    if (addedMatch) added.push({ line, note: addedMatch[1]!.replace(/\s+/g, " ").trim() || "Added content (no note)" });
    else findings.push({ level: "warning", code: "comment_removed", where: `${where} line ${line}`, message: "An HTML comment that is not an ADDED note was removed from the learner text." });
    cuts.push([start, start + m[0].length]);
  }
  if (/<!--/.test(masked.replace(/<!--[\s\S]*?-->/g, ""))) {
    findings.push({ level: "error", code: "comment_unclosed", where, message: "An HTML comment is not closed (-->)." });
  }
  let text = body;
  for (const [s, e] of cuts.reverse()) text = text.slice(0, s) + text.slice(e);
  // Collapse blank lines left behind by removed comments.
  text = text.replace(/\n{3,}/g, "\n\n").trim() + "\n";

  let removedTitleHeading = false;
  const firstHeading = text.match(/^#\s+(.+)\n/);
  if (firstHeading && opts.title !== undefined) {
    text = text.slice(firstHeading[0].length).replace(/^\n+/, "");
    removedTitleHeading = true;
    if (firstHeading[1]!.trim() !== opts.title.trim()) {
      findings.push({ level: "warning", code: "title_heading_differs", where, message: "The first heading differs from the front matter title; the front matter title is used." });
    }
  }

  const scan = maskCode(text);
  if (DANGEROUS.test(scan)) {
    findings.push({ level: "error", code: "unsafe_html", where, message: "Script, frame or form tags, or event handlers, outside code blocks are not allowed." });
  }
  for (const m of scan.matchAll(/<\s*\/?\s*([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*>/g)) {
    const tag = m[1]!.toLowerCase();
    if (SAFE_HTML_ALLOWLIST.has(tag)) continue;
    findings.push({
      level: "error",
      code: "raw_html",
      where: `${where} line ${lineOf(text, m.index ?? 0) + offset}`,
      message: `Raw HTML <${tag}> outside a code block is not allowed (allowed: ${[...SAFE_HTML_ALLOWLIST].join(", ")}). Put code in a fenced block.`,
    });
  }
  for (const issue of validateMarkdown(text)) {
    findings.push({ level: "error", code: "image", where: `${where} line ${issue.line + offset}`, message: issue.message });
  }
  if (/!\[[^\]]*\]\(\s*data:/i.test(scan)) {
    findings.push({ level: "error", code: "embedded_media", where, message: "Embedded data: media is not allowed; store a media reference instead." });
  }
  for (const m of scan.matchAll(/(?<!!)\[[^\]]+\]\(([^)\s]+)\)/g)) {
    if (!safeUrl(m[1]!)) {
      findings.push({ level: "error", code: "unsafe_link", where: `${where} line ${lineOf(text, m.index ?? 0) + offset}`, message: "Links must be https://, start with /, or be mailto:." });
    }
  }
  return { text, added, findings, removedTitleHeading };
}

// ---------------------------------------------------------------------------
// Personal data patterns (learner-identifying data must never be in a package)
// ---------------------------------------------------------------------------

/** South African ID number: 13 digits, valid date of birth and Luhn check digit. */
function isSaId(d: string): boolean {
  if (!/^\d{13}$/.test(d)) return false;
  const mm = Number(d.slice(2, 4));
  const dd = Number(d.slice(4, 6));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) {
    let n = Number(d[12 - i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /(?:\+27|\b0)[6-8]\d[ -]?\d{3}[ -]?\d{4}\b/g;
const DIGITS13 = /(?<!\d)\d{13}(?!\d)/g;
/** Placeholder addresses that are safe in teaching material. */
const SAFE_EMAIL_DOMAINS = /@(example\.(com|org|net)|[a-z0-9.-]+\.(invalid|test|example))$/i;

/** Report (never print) values that look like personal data. */
export function scanPersonalData(path: string, text: string): Finding[] {
  const out: Finding[] = [];
  const report = (kind: string, index: number) =>
    out.push({ level: "error", code: "personal_data", where: `${path} line ${lineOf(text, index)}`, message: `Looks like ${kind}. Remove personal data from the package (the value is not shown here).` });
  for (const m of text.matchAll(EMAIL)) if (!SAFE_EMAIL_DOMAINS.test(m[0])) report("an email address", m.index ?? 0);
  for (const m of text.matchAll(PHONE)) report("a phone number", m.index ?? 0);
  for (const m of text.matchAll(DIGITS13)) if (isSaId(m[0])) report("an ID number", m.index ?? 0);
  return out;
}
