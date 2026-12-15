import { zipSync } from "fflate";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { parseCoursePage } from "@/lib/contentImport/coursePage";
import { SHORT_EXAMPLE_PACKAGE } from "@/lib/contentImport/exampleShortCourse";
import { readPackageZip } from "@/lib/contentImport/files";
import { type PackageFiles, parsePackage } from "@/lib/contentImport/parse";
import { courseCoverPath, coverVersion, randToCents } from "@/lib/courseOffer";
import { COVER_MAX_BYTES, CoverError, cleanAlt, coverKey, packageCover, processCover } from "@/lib/server/courseCover";

// Course page fields from packages and the cover pipeline (ADR-023;
// design.md §14, 2026-12-06). No database. All content is made up.

const files = (entries: Record<string, string> = {}): PackageFiles => new Map(Object.entries(entries));
const codes = (r: { findings: { code: string; level: string }[] }, level = "error") =>
  r.findings.filter((f) => f.level === level).map((f) => f.code);

/** A real image of the given size and format, made by sharp. */
async function image(width: number, height: number, format: "png" | "jpeg" | "webp" | "gif" = "png") {
  const img = sharp({ create: { width, height, channels: 3, background: { r: 200, g: 40, b: 50 } } });
  return new Uint8Array(await img.toFormat(format).toBuffer());
}

describe("randToCents", () => {
  it("reads rand amounts, treating blank and 0 as free", () => {
    expect(randToCents("450")).toBe(45000);
    expect(randToCents("450.5")).toBe(45050);
    expect(randToCents("R 1 250.50")).toBe(125050);
    expect(randToCents(450)).toBe(45000);
    expect(randToCents("")).toBeNull();
    expect(randToCents("0")).toBeNull();
    expect(randToCents(undefined)).toBeNull();
  });

  it("refuses negatives, extra decimals, words and huge amounts", () => {
    for (const bad of ["-5", "4.505", "free", "1e3", "1000000.01", 1e21]) expect(randToCents(bad)).toBe("invalid");
  });
});

describe("cover versions", () => {
  it("puts the image hash in the URL so caches never go stale", () => {
    const key = coverKey("11111111-1111-4111-8111-111111111111", "abc123");
    expect(key).toBe("course-covers/11111111-1111-4111-8111-111111111111/abc123.webp");
    expect(coverVersion(key)).toBe("abc123");
    expect(courseCoverPath("q1", "abc123")).toBe("/learn/courses/q1/cover?v=abc123");
  });
});

describe("parseCoursePage", () => {
  it("reads the overview, cover and price", () => {
    const r = parseCoursePage(
      files({ "overview.md": "## Who it's for\n\nEveryone.\n" }),
      new Set(["cover.jpg"]),
      { cover_image: "cover.jpg", cover_alt: "  A microphone   on a desk ", price_rand: 450, subtitle: " Unlocking  the power of AI " },
      "course.yaml",
      { priced: true },
    );
    expect(r.findings).toEqual([]);
    expect(r.data).toEqual({
      overview: "## Who it's for\n\nEveryone.",
      subtitle: "Unlocking the power of AI",
      priceCents: 45000,
      cover: { file: "cover.jpg", alt: "A microphone on a desk" },
      codingPartner: null,
    });
  });

  it("is all optional", () => {
    const r = parseCoursePage(files(), new Set(), {}, "course.yaml", { priced: true });
    expect(r).toEqual({
      data: { overview: null, subtitle: null, priceCents: null, cover: null, codingPartner: null },
      findings: [],
    });
  });

  it("reads coding_partner as true or false, and refuses anything else (design.md §14, 2026-12-11)", () => {
    const parse = (yaml: Record<string, unknown>, file = "course.yaml") =>
      parseCoursePage(files(), new Set(), yaml, file, { priced: file === "course.yaml" });
    expect(parse({ coding_partner: true }).data.codingPartner).toBe(true);
    expect(parse({ coding_partner: false }, "qualification.yaml").data.codingPartner).toBe(false);
    expect(parse({}).data.codingPartner).toBeNull();
    for (const bad of ["yes", 1, "true"]) {
      const r = parse({ coding_partner: bad });
      expect(codes(r)).toEqual(["coding_partner"]);
      expect(r.data.codingPartner).toBeNull();
    }
  });

  it("needs the named image to exist, have a cover name and carry alt text", () => {
    const parse = (yaml: Record<string, unknown>, assets: string[] = ["cover.png"]) =>
      parseCoursePage(files(), new Set(assets), yaml, "course.yaml", { priced: true });
    expect(codes(parse({ cover_image: "cover.png" }))).toEqual(["cover"]);
    expect(codes(parse({ cover_image: "cover.png", cover_alt: "x" }, []))).toEqual(["cover"]);
    expect(codes(parse({ cover_image: "photo.png", cover_alt: "x" }))).toEqual(["cover"]);
    expect(codes(parse({ cover_image: "cover.png", cover_alt: "x".repeat(201) }))).toEqual(["cover"]);
  });

  it("warns about an image that isn't named and alt text without an image", () => {
    const r = parseCoursePage(files(), new Set(["cover.png"]), { cover_alt: "A desk" }, "course.yaml", { priced: true });
    expect(codes(r, "warning").sort()).toEqual(["cover", "unused_file"]);
    expect(r.data.cover).toBeNull();
  });

  it("limits the subtitle to one short line", () => {
    const r = parseCoursePage(files(), new Set(), { subtitle: "x".repeat(121) }, "course.yaml", { priced: true });
    expect(codes(r)).toEqual(["subtitle"]);
  });

  it("ignores a price on QCTO programmes (they never show one)", () => {
    const r = parseCoursePage(files(), new Set(), { price_rand: 450 }, "qualification.yaml", { priced: false });
    expect(r.data.priceCents).toBeNull();
    expect(codes(r, "warning")).toEqual(["not_stored"]);
  });

  it("rejects a bad price and unsafe overview Markdown", () => {
    expect(codes(parseCoursePage(files(), new Set(), { price_rand: "R4.505" }, "course.yaml", { priced: true }))).toEqual(["price"]);
    const html = parseCoursePage(files({ "overview.md": "Hi <script>alert(1)</script>\n" }), new Set(), {}, "course.yaml", { priced: true });
    expect(codes(html)).toContain("unsafe_html");
    const noAlt = parseCoursePage(files({ "overview.md": "![](https://example.com/a.png)\n" }), new Set(), {}, "course.yaml", { priced: true });
    expect(codes(noAlt)).toContain("image");
  });

  it("is wired into the short-course parser (example package: overview, free)", () => {
    const { pkg, findings } = parsePackage(new Map(Object.entries(SHORT_EXAMPLE_PACKAGE)));
    expect(findings.filter((f) => f.level !== "info")).toEqual([]);
    expect(pkg?.coursePage.overview).toMatch(/^## Who it's for/);
    expect(pkg?.coursePage.priceCents).toBeNull();
  });
});

describe("package zips with a cover", () => {
  const enc = new TextEncoder();
  it("keeps a root cover image as an asset and still skips other images", async () => {
    const png = await image(32, 32);
    const zip = zipSync({
      "SC-x/course.yaml": enc.encode("id: SC-x\n"),
      "SC-x/cover.png": png,
      "SC-x/modules/photo.png": png,
    });
    const read = readPackageZip(zip);
    expect([...read.assets.keys()]).toEqual(["cover.png"]);
    expect(read.findings.map((f) => `${f.code} ${f.where}`)).toEqual(["skipped_file modules/photo.png"]);
  });
});

describe("processCover", () => {
  it("crops any shape from the centre to a 640×360 WebP", async () => {
    for (const [w, h, f] of [[800, 800, "png"], [300, 1000, "jpeg"], [2000, 600, "webp"]] as const) {
      const out = await processCover(await image(w, h, f));
      const meta = await sharp(out.bytes).metadata();
      expect({ format: meta.format, width: meta.width, height: meta.height }).toEqual({ format: "webp", width: 640, height: 360 });
      expect(out.hash).toMatch(/^[0-9a-f]{16}$/);
    }
  });

  it("drops metadata such as EXIF location", async () => {
    const withExif = new Uint8Array(
      await sharp(await image(400, 300, "jpeg"))
        .withExif({ IFD0: { Copyright: "Private camera owner" } })
        .jpeg()
        .toBuffer(),
    );
    expect((await sharp(withExif).metadata()).exif).toBeDefined();
    const out = await processCover(withExif);
    expect((await sharp(out.bytes).metadata()).exif).toBeUndefined();
  });

  it("is deterministic, so the same image keeps the same key", async () => {
    const src = await image(500, 500);
    expect((await processCover(src)).hash).toBe((await processCover(src)).hash);
  });

  it("refuses other formats, non-images, empty and oversized files", async () => {
    await expect(processCover(await image(50, 50, "gif"))).rejects.toThrow(CoverError);
    await expect(processCover(new TextEncoder().encode("<svg/>"))).rejects.toThrow(CoverError);
    await expect(processCover(new Uint8Array())).rejects.toThrow(CoverError);
    await expect(processCover(new Uint8Array(COVER_MAX_BYTES + 1))).rejects.toThrow(/larger than 4 MB/);
  });

  it("turns a broken package cover into an error finding, not a crash", async () => {
    const bad = await packageCover("cover.png", new Map([["cover.png", new TextEncoder().encode("not an image")]]));
    expect(bad.cover).toBeNull();
    expect(bad.findings).toMatchObject([{ level: "error", code: "cover", where: "cover.png" }]);
    expect(await packageCover(undefined, new Map())).toEqual({ cover: null, findings: [] });
  });
});

describe("cleanAlt", () => {
  it("trims and limits alt text", () => {
    expect(cleanAlt("  A   desk ")).toBe("A desk");
    expect(() => cleanAlt("   ")).toThrow(CoverError);
    expect(() => cleanAlt("x".repeat(201))).toThrow(CoverError);
  });
});
