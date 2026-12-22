import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFFont, type PDFPage, rgb } from "pdf-lib";
import sharp from "sharp";
import { assessmentText, courseFacts } from "@/lib/courseFacts";
import { parseMarkdown } from "@/lib/markdownParse";
import { ORG, orgWebsiteLabel } from "@/lib/tenant";
import type { PublicCourse } from "./coursePublic";

/**
 * The course syllabus PDF (ADR-023; design.md §14, 2026-12-06), laid out
 * like GRIT Hub's usual syllabus: A4 portrait, the logo centred on every
 * page, "Course Syllabus", the title (Playfair Display) and subtitle, then
 * a facts column on the left of page 1 and the content on the right:
 * overview, one block per module (duration, learning objectives, topics
 * covered), assessment & certification. A dotted rule and the
 * organisation's contact details close every page. Inter for the text.
 *
 * Deterministic (no "now"): the same course version always renders the same
 * bytes, so it is cached per version and its size can show on the page.
 */

const PAGE: [number, number] = [595.28, 841.89];
const [W, H] = PAGE;
const SIDE = 56;
const TOP = 46;
const FOOTER_TOP = 108; // content stops above this
const LEFT_W = 140;
const GUTTER = 26;
const RIGHT_X = SIDE + LEFT_W + GUTTER;
const RIGHT_W = W - SIDE - RIGHT_X;
const CHARCOAL = rgb(0x2e / 255, 0x30 / 255, 0x3b / 255);
const GREY = rgb(0x5f / 255, 0x66 / 255, 0x6d / 255);
const RULE = rgb(0.85, 0.85, 0.85);

const asset = (...p: string[]) => readFile(path.join(process.cwd(), ...p));

let logoPng: Promise<Buffer> | undefined;
function logo(): Promise<Buffer> {
  logoPng ??= asset("public", "brand", "grithub-logo-horz.svg").then((svg) => sharp(svg, { density: 300 }).png().toBuffer());
  return logoPng;
}

/** Basic Latin font plus Latin Extended for the letters it lacks (both subset). */
type Face = { latin: PDFFont; ext: PDFFont; has: Set<number> };
type Seg = { text: string; bold: boolean };
type Fonts = { regular: Face; bold: Face; display: Face };

/** **bold** stays bold; `code`, *emphasis* and [links](url) become plain text. */
export function inlineSegs(md: string): Seg[] {
  const plain = md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1$2")
    .replace(/_([^_\s][^_]*)_/g, "$1");
  const segs: Seg[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  for (const m of plain.matchAll(re)) {
    if (m.index! > last) segs.push({ text: plain.slice(last, m.index), bold: false });
    segs.push({ text: m[1]!, bold: true });
    last = m.index! + m[0].length;
  }
  if (last < plain.length) segs.push({ text: plain.slice(last), bold: false });
  return segs.filter((s) => s.text.length > 0);
}

class Writer {
  page!: PDFPage;
  y = 0;
  pages: PDFPage[] = [];
  constructor(
    private doc: PDFDocument,
    private fonts: Fonts,
    private logoImg: Awaited<ReturnType<PDFDocument["embedPng"]>>,
  ) {}

  newPage(): void {
    this.page = this.doc.addPage(PAGE);
    this.pages.push(this.page);
    const h = 40;
    const w = (this.logoImg.width / this.logoImg.height) * h;
    this.page.drawImage(this.logoImg, { x: (W - w) / 2, y: H - TOP - h, width: w, height: h });
    this.y = H - TOP - h - 26;
  }

  /** Start a new page unless `need` points still fit. */
  ensure(need: number): void {
    if (this.y - need < FOOTER_TOP) this.newPage();
  }

  private faceFor(bold: boolean, display = false): Face {
    return display ? this.fonts.display : bold ? this.fonts.bold : this.fonts.regular;
  }

  /** Runs of one font each: basic Latin where it has the letter, else Latin Extended. */
  private runs(text: string, face: Face): { s: string; font: PDFFont }[] {
    const out: { s: string; font: PDFFont }[] = [];
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      const font = cp === 32 || face.has.has(cp) ? face.latin : face.ext;
      const safe = font === face.ext && !face.ext.getCharacterSet().includes(cp) ? "?" : ch;
      const lastRun = out.at(-1);
      if (lastRun && lastRun.font === font) lastRun.s += safe;
      else out.push({ s: safe, font });
    }
    return out;
  }

  width(text: string, size: number, bold = false, display = false): number {
    return this.runs(text, this.faceFor(bold, display)).reduce((w, r) => w + r.font.widthOfTextAtSize(r.s, size), 0);
  }

  private draw(text: string, x: number, y: number, size: number, bold: boolean, display: boolean, color = CHARCOAL): void {
    let cx = x;
    for (const r of this.runs(text, this.faceFor(bold, display))) {
      this.page.drawText(r.s, { x: cx, y, size, font: r.font, color });
      cx += r.font.widthOfTextAtSize(r.s, size);
    }
  }

  /** Wrap mixed bold/regular text into lines no wider than `width`. */
  wrap(segs: Seg[], size: number, width: number, display = false): Seg[][] {
    const words: Seg[] = [];
    for (const s of segs) {
      for (const part of s.text.replace(/\s+/g, " ").split(/(?<= )/)) if (part) words.push({ text: part, bold: s.bold });
    }
    const lines: Seg[][] = [];
    let cur: Seg[] = [];
    let w = 0;
    for (const word of words) {
      const ww = this.width(word.text, size, word.bold, display);
      const trimmed = this.width(word.text.trimEnd(), size, word.bold, display);
      if (cur.length && w + trimmed > width) {
        lines.push(cur);
        cur = [];
        w = 0;
        if (word.text === " ") continue;
      }
      cur.push(word);
      w += ww;
    }
    if (cur.length) lines.push(cur);
    return lines;
  }

  /** Flowing text at `x`, breaking pages as needed. Returns nothing; moves y. */
  text(segs: Seg[] | string, opts: { x?: number; width?: number; size?: number; leading?: number; display?: boolean; color?: ReturnType<typeof rgb>; bold?: boolean; center?: boolean } = {}): void {
    const size = opts.size ?? 10.5;
    const leading = opts.leading ?? size * 1.4;
    const x = opts.x ?? RIGHT_X;
    const width = opts.width ?? RIGHT_W;
    const list = typeof segs === "string" ? [{ text: segs, bold: opts.bold ?? false }] : segs;
    for (const ln of this.wrap(list, size, width, opts.display)) {
      this.ensure(leading);
      this.y -= leading;
      let cx = x;
      if (opts.center) {
        const lw = ln.reduce((t, s) => t + this.width(s.text, size, s.bold, opts.display), 0);
        cx = x + (width - lw) / 2;
      }
      for (const s of ln) {
        this.draw(s.text, cx, this.y + leading - size * 1.05, size, s.bold, Boolean(opts.display), opts.color);
        cx += this.width(s.text, size, s.bold, opts.display);
      }
    }
  }

  /** A bullet or numbered item with a hanging indent. */
  item(marker: string, segs: Seg[], indent = 14, size = 10.5): void {
    const leading = size * 1.4;
    const x = RIGHT_X + indent;
    const lines = this.wrap(segs, size, RIGHT_W - indent - 14);
    lines.forEach((ln, i) => {
      this.ensure(leading);
      this.y -= leading;
      const base = this.y + leading - size * 1.05;
      if (i === 0) this.draw(marker, x, base, size, false, false);
      let cx = x + 14;
      for (const s of ln) {
        this.draw(s.text, cx, base, size, s.bold, false);
        cx += this.width(s.text, size, s.bold);
      }
    });
  }

  gap(points: number): void {
    this.y -= points;
  }

  rule(): void {
    this.ensure(24);
    this.y -= 12;
    this.page.drawLine({ start: { x: RIGHT_X, y: this.y }, end: { x: W - SIDE, y: this.y }, thickness: 0.6, color: RULE });
    this.y -= 12;
  }

  heading(text: string, size = 12): void {
    this.ensure(size * 1.4 + 24);
    this.gap(6);
    this.text(text, { size, bold: true });
    this.gap(2);
  }

  /** The left facts column on page 1, drawn from `top` without moving y. */
  facts(items: { label: string; value: string }[], top: number): void {
    let y = top;
    for (const f of items) {
      y -= 13;
      this.draw(f.label, SIDE, y, 10, true, false);
      for (const part of f.value.split(" · ")) {
        for (const ln of this.wrap([{ text: part, bold: false }], 10, LEFT_W)) {
          y -= 13;
          this.draw(ln.map((s) => s.text).join("").trimEnd(), SIDE, y, 10, false, false, GREY);
        }
      }
      y -= 10;
    }
  }

  /** Dotted rule and the organisation's details in four columns, on every page. */
  footers(): void {
    const cols = [
      [ORG.legalName],
      [...ORG.address],
      [...ORG.phones],
      [orgWebsiteLabel(), ORG.email],
    ];
    const colW = (W - 2 * SIDE) / 4;
    for (const page of this.pages) {
      this.page = page;
      const ruleY = 88;
      for (let x = SIDE; x < W - SIDE; x += 3) page.drawCircle({ x, y: ruleY, size: 0.45, color: GREY });
      cols.forEach((lines, i) => {
        let y = ruleY - 16;
        for (const raw of lines) {
          for (const ln of this.wrap([{ text: raw, bold: false }], 7.5, colW - 10)) {
            this.draw(ln.map((s) => s.text).join("").trimEnd(), SIDE + i * colW, y, 7.5, false, false, GREY);
            y -= 9.5;
          }
        }
      });
    }
  }
}

export async function renderSyllabusPdf(c: PublicCourse, courseUrl: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Course syllabus: ${c.title}`);
  doc.setAuthor(ORG.legalName);
  doc.setSubject(courseUrl);
  // Fixed from the course version, so the same version renders the same bytes.
  const stamp = new Date(Number(c.version.split("-")[0]) || 0);
  doc.setCreationDate(stamp);
  doc.setModificationDate(stamp);

  const face = async (latin: string, ext: string): Promise<Face> => {
    const l = await doc.embedFont(await asset("public", "fonts", latin), { subset: true });
    const e = await doc.embedFont(await asset("public", "fonts", ext), { subset: true });
    return { latin: l, ext: e, has: new Set(l.getCharacterSet()) };
  };
  const fonts: Fonts = {
    regular: await face("inter-latin-400-normal.ttf", "inter-latin-ext-400-normal.ttf"),
    bold: await face("inter-latin-600-normal.ttf", "inter-latin-ext-600-normal.ttf"),
    display: await face("playfair-display-latin-600-normal.ttf", "playfair-display-latin-ext-600-normal.ttf"),
  };
  const w = new Writer(doc, fonts, await doc.embedPng(await logo()));

  // ---- Title block (page 1) -------------------------------------------------------
  w.newPage();
  w.text("Course Syllabus", { x: SIDE, width: W - 2 * SIDE, size: 11, center: true });
  w.gap(4);
  w.text(c.title, { x: SIDE, width: W - 2 * SIDE, size: 26, leading: 32, display: true, center: true });
  if (c.subtitle) w.text(c.subtitle, { x: SIDE, width: W - 2 * SIDE, size: 14, leading: 20, center: true });
  w.gap(30);

  // ---- Facts (left, page 1) ----------------------------------------------------------
  const facts = courseFacts({
    kind: c.kind,
    nqfLevel: c.nqfLevel,
    priceCents: c.priceCents,
    priceNote: c.priceNote,
    totalMinutes: c.totalMinutes,
    moduleCount: c.modules.length,
    hasFinalExam: c.finalExam !== null,
    // The note goes on its own line (facts() breaks values at " · ").
  }).map((f) => (f.key === "price" ? { ...f, value: `${f.value} (at the time of download)${f.note ? ` · ${f.note}` : ""}` } : f));
  w.facts(facts, w.y);

  // ---- Content (right) ------------------------------------------------------------------
  w.heading("Course overview");
  if (c.summary && !c.overview) w.text(c.summary);
  for (const b of parseMarkdown(c.overview ?? "")) {
    if (b.type === "heading") w.heading(b.text, b.level === 2 ? 12 : 11);
    else if (b.type === "paragraph") {
      w.gap(4);
      w.text(inlineSegs(b.text));
    } else if (b.type === "list") {
      w.gap(2);
      b.items.forEach((item, i) => {
        w.item(b.ordered ? `${i + 1}.` : "•", inlineSegs(item));
        // Numbered items breathe a little, as in GRIT Hub's own syllabi.
        if (b.ordered) w.gap(4);
      });
    } else if (b.type === "callout" || b.type === "quote") {
      w.gap(4);
      w.text(inlineSegs(b.lines.join(" ")));
    } else if (b.type === "code") {
      w.gap(4);
      w.text(b.code, { size: 9.5 });
    }
    // Images and rules are left out of the printed syllabus.
  }

  for (const m of c.modules) {
    w.rule();
    w.ensure(90);
    w.text(`Module ${m.number}: ${m.title}`, { size: 15, leading: 20, display: true });
    if (m.minutes > 0) w.text([{ text: "Duration: ", bold: true }, { text: `${m.minutes} minutes`, bold: false }]);
    // Practical modules: their task count (design.md §14, 2026-12-15).
    if (m.kind === "practical") w.text([{ text: "Practical tasks: ", bold: true }, { text: String(m.practicalTasks), bold: false }]);
    const objectives = [...new Set(m.lessons.flatMap((l) => l.outcomes))];
    if (objectives.length) {
      w.heading("Learning objectives:", 10.5);
      for (const o of objectives) w.item("•", inlineSegs(o));
    }
    if (m.lessons.length) {
      w.heading("Topics covered:", 10.5);
      m.lessons.forEach((l, i) =>
        w.item(`${i + 1}.`, [{ text: l.title, bold: true }, ...(l.minutes ? [{ text: ` (${l.minutes} min)`, bold: false }] : [])]),
      );
    }
  }

  const assessment = assessmentText(c.finalExam);
  if (assessment) {
    w.rule();
    w.heading("Assessment & certification");
    w.text(assessment);
  }
  w.gap(10);
  w.text([{ text: "Course page: ", bold: true }, { text: courseUrl, bold: false }], { size: 9.5, color: GREY });

  w.footers();
  return doc.save({ useObjectStreams: true });
}

// ---- Per-version cache -------------------------------------------------------------------

const cache = new Map<string, Promise<Uint8Array>>();
const CACHE_MAX = 50;

/** The syllabus for one course version, rendered once per server process. */
export function syllabusFor(c: PublicCourse, courseUrl: string): Promise<Uint8Array> {
  const key = `${c.id}:${c.version}:${courseUrl}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = renderSyllabusPdf(c, courseUrl);
    hit.catch(() => cache.delete(key));
    cache.set(key, hit);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  }
  return hit;
}

/** "84 KB", "1.2 MB" */
export function fileSize(bytes: number): string {
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}
