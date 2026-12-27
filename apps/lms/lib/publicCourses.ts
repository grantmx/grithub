import { courseCoverPath, coursePath, priceLabel } from "@/lib/courseOffer";
import { plainText } from "@/lib/markdownParse";

/**
 * The public course feed (GET /api/public/courses, 2026-12-16): published
 * courses for the marketing site's program cards. Course facts only: no
 * learner data, no "interested" flag, no enrolment or cohort details.
 * Absolute URLs, since the feed is read from another site. Pure, no I/O.
 */

export type PublicCourse = {
  id: string;
  title: string;
  summary: string | null;
  kind: "accredited" | "short_course";
  nqfLevel: number | null;
  /** QCTO credits; null for short courses, or when not set yet. */
  credits: number | null;
  /** The course's length in calendar days, when one is set. */
  durationDays: number | null;
  /** Total estimated minutes of its lessons (0 when none have an estimate). */
  studyMinutes: number;
  /** "Free", "R450", "From R18 000", or null (an accredited course with no price yet). */
  priceLabel: string | null;
  /** The course page. */
  url: string;
  /** The cover image (640×360 WebP), or null when the course has none. */
  coverUrl: string | null;
  coverAlt: string | null;
  /** ISO time the course was added (newest first = "Featured"). */
  createdAt: string;
  /** Topic names, in catalogue order; empty for "Other courses". */
  topics: string[];
};

export type PublicCourseFeed = { courses: PublicCourse[] };

/** What the feed needs from the catalogue (lib/server/catalogue.ts). */
export type FeedGroup = {
  topic: { name: string } | null;
  courses: {
    id: string;
    title: string;
    summary: string | null;
    kind: "accredited" | "short_course";
    nqfLevel: number | null;
    priceCents: number | null;
    priceNote: string | null;
    createdAt: Date;
    credits: number | null;
    durationDays: number | null;
    studyMinutes: number;
    cover: { alt: string; version: string } | null;
  }[];
};

/**
 * One entry per course (a course with several topics is in several catalogue
 * groups), in catalogue order: topic order, then title.
 */
export function publicCourseFeed(groups: FeedGroup[], appUrl: string): PublicCourseFeed {
  const origin = appUrl.replace(/\/+$/, "");
  const byId = new Map<string, PublicCourse>();
  for (const g of groups) {
    for (const c of g.courses) {
      const seen = byId.get(c.id);
      if (seen) {
        if (g.topic) seen.topics.push(g.topic.name);
        continue;
      }
      byId.set(c.id, {
        id: c.id,
        title: c.title,
        summary: c.summary ? plainText(c.summary) : null,
        kind: c.kind,
        nqfLevel: c.nqfLevel,
        credits: c.credits,
        durationDays: c.durationDays,
        studyMinutes: c.studyMinutes,
        priceLabel: priceLabel(c),
        url: `${origin}${coursePath(c.id)}`,
        coverUrl: c.cover ? `${origin}${courseCoverPath(c.id, c.cover.version)}` : null,
        coverAlt: c.cover?.alt ?? null,
        createdAt: c.createdAt.toISOString(),
        topics: g.topic ? [g.topic.name] : [],
      });
    }
  }
  return { courses: [...byId.values()] };
}
