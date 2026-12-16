import type { Metadata } from "next";
import { plainText } from "@/lib/markdownParse";

/**
 * Share and search metadata for public course and bundle pages (2026-12-15):
 * the page's canonical address and its cover as the Open Graph / Twitter
 * image. Crawlers and link previews need absolute URLs, so every path is
 * joined to the app's origin (`appUrl`, no trailing slash). Covers are
 * served 640×360 (lib/server/courseCover.ts). Pure, no I/O.
 */
export function shareMetadata(input: {
  appUrl: string;
  /** The page's path, e.g. /learn/courses/<id>. */
  path: string;
  title: string;
  description?: string;
  /** Cover path with its version (courseCoverPath / bundleCoverPath), an absolute https URL, or null. */
  image: { path: string; alt: string } | null;
}): Pick<Metadata, "alternates" | "openGraph" | "twitter"> {
  const origin = input.appUrl.replace(/\/+$/, "");
  const url = `${origin}${input.path}`;
  const images = input.image
    ? [
        {
          // Already absolute for outside pictures (a library video's YouTube/Vimeo picture).
          url: /^https:\/\//.test(input.image.path) ? input.image.path : `${origin}${input.image.path}`,
          width: 640,
          height: 360,
          alt: input.image.alt,
        },
      ]
    : undefined;
  return {
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      url,
      title: input.title,
      description: input.description,
      images,
    },
    twitter: {
      card: images ? "summary_large_image" : "summary",
      title: input.title,
      description: input.description,
      images,
    },
  };
}

/** What the course JSON-LD needs from a public course (lib/server/coursePublic.ts). */
export type CourseLdInput = {
  id: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
  kind: "accredited" | "short_course";
  nqfLevel: number | null;
  priceCents: number | null;
  totalMinutes: number;
  modules: { title: string; kind: "knowledge" | "practical"; minutes: number }[];
};

const isoMinutes = (m: number) => `PT${Math.round(m)}M`;

/**
 * schema.org Course for a published course page (Google course rich results;
 * 2026-12-15). Absolute URLs throughout. Provider comes from ORG (passed in,
 * lib/tenant.ts). Price: short courses with no price are free; an accredited
 * programme with no price has no offer at all (its price isn't set, it isn't
 * free). Mode: Online, or Blended when there is a Practical module.
 */
export function courseJsonLd(
  c: CourseLdInput,
  opts: {
    appUrl: string;
    path: string;
    image: string | null;
    provider: { name: string; legalName: string; url: string };
  },
): Record<string, unknown> {
  const origin = opts.appUrl.replace(/\/+$/, "");
  const url = `${origin}${opts.path}`;
  const offer =
    c.priceCents !== null && c.priceCents > 0
      ? { "@type": "Offer", category: "Paid", price: (c.priceCents / 100).toFixed(2), priceCurrency: "ZAR", url }
      : c.kind === "short_course" && c.priceCents === null
        ? { "@type": "Offer", category: "Free", price: "0", priceCurrency: "ZAR", url }
        : null;
  const blended = c.modules.some((m) => m.kind === "practical");
  return {
    "@context": "https://schema.org",
    "@type": "Course",
    "@id": url,
    url,
    name: c.title,
    description: c.subtitle ?? (c.summary ? plainText(c.summary) : c.title),
    ...(opts.image ? { image: `${origin}${opts.image}` } : {}),
    inLanguage: "en",
    provider: { "@type": "Organization", name: opts.provider.name, legalName: opts.provider.legalName, url: opts.provider.url },
    ...(c.kind === "accredited" && c.nqfLevel !== null ? { educationalLevel: `NQF Level ${c.nqfLevel}` } : {}),
    ...(offer ? { offers: [offer] } : {}),
    hasCourseInstance: [
      {
        "@type": "CourseInstance",
        courseMode: blended ? "Blended" : "Online",
        ...(c.totalMinutes > 0 ? { courseWorkload: isoMinutes(c.totalMinutes) } : {}),
      },
    ],
    ...(c.modules.length > 0
      ? {
          syllabusSections: c.modules.map((m) => ({
            "@type": "Syllabus",
            name: m.title,
            ...(m.minutes > 0 ? { timeRequired: isoMinutes(m.minutes) } : {}),
          })),
        }
      : {}),
  };
}

/** JSON for a <script type="application/ld+json">: `<` escaped so course text can't close the tag. */
export const jsonLdScript = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
