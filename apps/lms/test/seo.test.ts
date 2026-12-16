import { describe, expect, it } from "vitest";
import { courseJsonLd, jsonLdScript, shareMetadata } from "@/lib/seo";

describe("shareMetadata (absolute share URLs, 2026-12-15)", () => {
  it("makes the canonical address and cover image absolute", () => {
    const m = shareMetadata({
      appUrl: "https://lms.test.invalid/",
      path: "/learn/courses/q1",
      title: "Course",
      description: "About it",
      image: { path: "/learn/courses/q1/cover?v=abc", alt: "A microphone" },
    });
    expect(m.alternates?.canonical).toBe("https://lms.test.invalid/learn/courses/q1");
    expect(m.openGraph).toMatchObject({
      url: "https://lms.test.invalid/learn/courses/q1",
      images: [{ url: "https://lms.test.invalid/learn/courses/q1/cover?v=abc", width: 640, height: 360, alt: "A microphone" }],
    });
    expect(m.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("keeps an outside https picture as it is (library videos, 2026-12-16)", () => {
    const m = shareMetadata({
      appUrl: "https://lms.test.invalid",
      path: "/library/r1",
      title: "Video",
      image: { path: "https://img.test.invalid/vi/abc/hqdefault.jpg", alt: "" },
    });
    expect(m.openGraph).toMatchObject({ images: [{ url: "https://img.test.invalid/vi/abc/hqdefault.jpg" }] });
  });

  it("leaves the image out when there is no cover", () => {
    const m = shareMetadata({ appUrl: "https://lms.test.invalid", path: "/learn/courses/bundles/b1", title: "Bundle", image: null });
    expect(m.openGraph).toMatchObject({ url: "https://lms.test.invalid/learn/courses/bundles/b1" });
    expect(m.openGraph && "images" in m.openGraph ? m.openGraph.images : undefined).toBeUndefined();
    expect(m.twitter).toMatchObject({ card: "summary" });
  });
});

describe("courseJsonLd (schema.org Course, 2026-12-15)", () => {
  const provider = { name: "Org", legalName: "Org NPC", url: "https://org.test.invalid" };
  const base = {
    id: "q1",
    title: "Course",
    subtitle: null,
    summary: "About it",
    kind: "short_course" as const,
    nqfLevel: null,
    priceCents: null,
    totalMinutes: 90,
    modules: [{ title: "Module 1", kind: "knowledge" as const, minutes: 90 }],
  };
  const opts = { appUrl: "https://lms.test.invalid", path: "/learn/courses/q1", image: "/learn/courses/q1/cover?v=a", provider };

  it("describes a free short course with absolute URLs", () => {
    expect(courseJsonLd(base, opts)).toMatchObject({
      "@context": "https://schema.org",
      "@type": "Course",
      url: "https://lms.test.invalid/learn/courses/q1",
      name: "Course",
      description: "About it",
      image: "https://lms.test.invalid/learn/courses/q1/cover?v=a",
      provider: { "@type": "Organization", name: "Org" },
      offers: [{ category: "Free", price: "0", priceCurrency: "ZAR" }],
      hasCourseInstance: [{ courseMode: "Online", courseWorkload: "PT90M" }],
      syllabusSections: [{ name: "Module 1", timeRequired: "PT90M" }],
    });
  });

  it("prices paid courses in rand; an unpriced accredited programme has no offer (not free)", () => {
    expect(courseJsonLd({ ...base, priceCents: 45050 }, opts).offers).toEqual([
      expect.objectContaining({ category: "Paid", price: "450.50", priceCurrency: "ZAR" }),
    ]);
    const prog = courseJsonLd(
      { ...base, kind: "accredited", nqfLevel: 4, modules: [...base.modules, { title: "Practical", kind: "practical", minutes: 0 }] },
      { ...opts, image: null },
    );
    expect(prog.offers).toBeUndefined();
    expect(prog.image).toBeUndefined();
    expect(prog).toMatchObject({ educationalLevel: "NQF Level 4", hasCourseInstance: [{ courseMode: "Blended" }] });
  });

  it("escapes < so course text can't close the script tag", () => {
    const out = jsonLdScript(courseJsonLd({ ...base, title: "</script><b>" }, opts));
    expect(out).not.toContain("<");
    expect(JSON.parse(out).name).toBe("</script><b>");
  });
});
