import type { PackageFiles } from "./parse";
import { randToCents } from "@/lib/courseOffer";
import { type Finding, asString, sanitiseBody } from "./text";

/**
 * Course page fields from a package (ADR-023; design.md §14, 2026-12-06),
 * shared by the QCTO and short-course parsers. Pure.
 *
 * - `overview.md` at the package root: the course page's overview
 *   (Markdown, the lesson subset). Optional.
 * - `cover_image` + `cover_alt` in course.yaml / qualification.yaml: a
 *   `cover.webp`, `cover.jpg` or `cover.png` at the package root. The image
 *   itself is checked and re-encoded when the package is imported.
 * - `subtitle` in course.yaml / qualification.yaml: one line (at most 120
 *   characters) under the title on the course page and syllabus.
 * - `price_rand` in course.yaml (short courses only): the price in rand;
 *   leave it out (or 0) for a free course.
 * - `coding_partner` in course.yaml / qualification.yaml: true for a coding
 *   programme, whose lessons get Fundisa's panel (chat + code editor;
 *   design.md §14, 2026-12-11). Leave it out to keep the current setting.
 */

export type CoursePageData = {
  overview: string | null;
  subtitle: string | null;
  /** Null = free. Always null for QCTO programmes (never priced on the page). */
  priceCents: number | null;
  cover: { file: string; alt: string } | null;
  /** Null = not in the package (the current setting is kept). */
  codingPartner: boolean | null;
};

export const COURSE_PAGE_KEYS = ["cover_image", "cover_alt", "subtitle", "coding_partner"] as const;
export const SUBTITLE_MAX = 120;
export const OVERVIEW_FILE = "overview.md";
export const OVERVIEW_MAX = 20_000;
export const COVER_FILE = /^cover\.(webp|jpe?g|png)$/i;
const ALT_MAX = 200;

export function parseCoursePage(
  files: PackageFiles,
  assets: ReadonlySet<string>,
  yaml: Record<string, unknown>,
  yamlFile: string,
  opts: { priced: boolean },
): { data: CoursePageData; findings: Finding[] } {
  const findings: Finding[] = [];
  const add = (level: Finding["level"], code: string, where: string, message: string) =>
    findings.push({ level, code, where, message });

  // ---- Overview ---------------------------------------------------------------
  let overview: string | null = null;
  const src = files.get(OVERVIEW_FILE);
  if (src !== undefined) {
    const clean = sanitiseBody(src, OVERVIEW_FILE);
    findings.push(...clean.findings);
    const text = clean.text.trim();
    if (!text) add("warning", "overview", OVERVIEW_FILE, "overview.md is empty; the course page shows no overview.");
    else if (text.length > OVERVIEW_MAX) add("error", "overview", OVERVIEW_FILE, `overview.md is ${text.length} characters; the most is ${OVERVIEW_MAX}.`);
    else overview = text;
  }

  // ---- Subtitle -----------------------------------------------------------------
  let subtitle: string | null = asString(yaml.subtitle).replace(/\s+/g, " ").trim() || null;
  if (subtitle && subtitle.length > SUBTITLE_MAX) {
    add("error", "subtitle", yamlFile, `subtitle is ${subtitle.length} characters; the most is ${SUBTITLE_MAX}.`);
    subtitle = null;
  }

  // ---- Cover image --------------------------------------------------------------
  let cover: CoursePageData["cover"] = null;
  const file = asString(yaml.cover_image).trim();
  const alt = asString(yaml.cover_alt).replace(/\s+/g, " ").trim();
  if (file) {
    if (!COVER_FILE.test(file)) {
      add("error", "cover", yamlFile, `cover_image "${file}" must be cover.webp, cover.jpg or cover.png at the package root.`);
    } else if (!assets.has(file)) {
      add("error", "cover", yamlFile, `cover_image names ${file}, but the package has no such file.`);
    } else if (!alt) {
      add("error", "cover", yamlFile, "cover_alt is required with cover_image: describe the image for people who can't see it.");
    } else if (alt.length > ALT_MAX) {
      add("error", "cover", yamlFile, `cover_alt is ${alt.length} characters; the most is ${ALT_MAX}.`);
    } else {
      cover = { file, alt };
    }
  } else if (alt) {
    add("warning", "cover", yamlFile, "cover_alt is set without cover_image; it is ignored.");
  }
  for (const a of assets) {
    if (a !== file) add("warning", "unused_file", a, "This image isn't named in cover_image; it is not imported.");
  }

  // ---- Price (short courses only) ---------------------------------------------------
  let priceCents: number | null = null;
  const rawPrice = yaml.price_rand;
  if (rawPrice !== undefined && rawPrice !== null && rawPrice !== "") {
    if (!opts.priced) {
      add("warning", "not_stored", yamlFile, "price_rand is only used for short courses; QCTO programmes show no price. It is ignored.");
    } else {
      const cents = randToCents(rawPrice);
      if (cents === "invalid") {
        add("error", "price", yamlFile, `price_rand "${String(rawPrice)}" must be an amount in rand, e.g. 450 or 450.50 (0 or left out = free).`);
      } else {
        priceCents = cents;
      }
    }
  }

  // ---- Coding partner -----------------------------------------------------------------
  let codingPartner: boolean | null = null;
  const rawCoding = yaml.coding_partner;
  if (rawCoding !== undefined && rawCoding !== null) {
    if (typeof rawCoding === "boolean") codingPartner = rawCoding;
    else add("error", "coding_partner", yamlFile, `coding_partner must be true or false, not "${String(rawCoding)}".`);
  }

  return { data: { overview, subtitle, priceCents, cover, codingPartner }, findings };
}
