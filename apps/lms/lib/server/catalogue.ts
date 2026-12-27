import { type CourseWelcome, toWelcome } from "./courseWelcome";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  courseInterests,
  qualificationTopics,
  qualifications,
  syncOutbox,
  topics,
  users,
} from "db";
import type { AccessContext, Requirement } from "@/lib/access";
import { coverVersion } from "@/lib/courseOffer";
import { authorize } from "./auth";
import { writeAudit } from "./audit";
import type { ServerCtx } from "./context";
import { ADMIN } from "./onboarding";

/**
 * Course publishing (topics, listing, publish/unpublish): SDP admins and super
 * admins (design.md §14, 2026-12-05).
 */
export const PUBLISHER: Requirement = {
  kind: "roles",
  anyOf: ["sdp_admin", "super_admin"],
  stepUp: true,
};

/**
 * Course catalogue: the browse list on the learner's Learn page, the learner's
 * "I'm interested" register, and the SDP admin's topic and listing settings
 * (design.md §14, 2026-11-14).
 *
 * Interest only: registering never creates an enrolment (public application
 * and enrolment stay deferred, phases.md). Every interest change also writes a
 * `course_interest.changed` outbox row for the Airtable sync (ids only).
 */

const USER: Requirement = { kind: "user" };

export const SUMMARY_MAX = 300;
export const TOPIC_NAME_MAX = 60;

export class CatalogueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CatalogueError";
  }
}

const isUniqueViolation = (e: unknown) =>
  String((e as { cause?: { code?: string } }).cause?.code) === "23505";

/** Listed = published (status active) and not archived. */
const listed = and(
  eq(qualifications.status, "active"),
  isNull(qualifications.archivedAt),
);

// ---------------------------------------------------------------------------
// Learner: browse and interest
// ---------------------------------------------------------------------------

export type CourseKind = "accredited" | "short_course";

export type CatalogueCourse = {
  id: string;
  title: string;
  /** Null for short courses (ADR-022), which show a "Short course" chip instead. */
  nqfLevel: number | null;
  kind: CourseKind;
  summary: string | null;
  interested: boolean;
  /** When the course was added; "Featured" on Home shows the newest. */
  createdAt: Date;
  /** Cover image (ADR-023), or null for the tile. */
  cover: CourseCover | null;
  /** Price in cents (rand); null = free (design.md §14, 2026-12-06). */
  priceCents: number | null;
  priceNote: string | null;
  /** QCTO credits; null for short courses, or when not set yet. */
  credits: number | null;
  /** The course's length in calendar days, when one is set. */
  durationDays: number | null;
  /** Total estimated minutes of its lessons (0 when none have an estimate). */
  studyMinutes: number;
};

export type CourseCover = { alt: string; version: string };

const toCover = (key: string | null, alt: string | null): CourseCover | null =>
  key && alt ? { alt, version: coverVersion(key) } : null;

export type CatalogueGroup = {
  /**
   * null = courses with no topic ("Other courses"), always last. A course with
   * several topics is in each of their groups (design.md §14, 2026-12-06).
   */
  topic: { id: string; name: string } | null;
  courses: CatalogueCourse[];
};

/**
 * Published courses grouped by topic, leaving out the ones the learner is
 * actively enrolled in (they're under "Your programmes" above). Signed out
 * (public Browse, 2026-12-15): every published course, none marked interested.
 */
export async function listCatalogue(
  ctx: Pick<ServerCtx, "db">,
  actor: AccessContext | null,
): Promise<CatalogueGroup[]> {
  const userId = actor?.userId ?? null;
  const rows = await ctx.db
    .select({
      id: qualifications.id,
      title: qualifications.title,
      nqfLevel: qualifications.nqfLevel,
      kind: qualifications.kind,
      summary: qualifications.summary,
      createdAt: qualifications.createdAt,
      coverKey: qualifications.coverBlobKey,
      coverAlt: qualifications.coverAlt,
      priceCents: qualifications.priceCents,
      priceNote: qualifications.priceNote,
      credits: qualifications.credits,
      durationDays: qualifications.durationDays,
      studyMinutes: sql<number>`(select coalesce(sum(s.estimated_minutes), 0)::int
        from sections s join modules m on m.id = s.module_id
        where m.qualification_id = "qualifications"."id")`,
      topicId: topics.id,
      topicName: topics.name,
      interested: userId === null ? sql<boolean>`false` : sql<boolean>`exists(
        select 1 from course_interests ci
         where ci.qualification_id = ${qualifications.id}
           and ci.user_id = ${userId}
           and ci.withdrawn_at is null)`,
    })
    .from(qualifications)
    .leftJoin(
      qualificationTopics,
      eq(qualificationTopics.qualificationId, qualifications.id),
    )
    .leftJoin(topics, eq(topics.id, qualificationTopics.topicId))
    .where(
      and(
        listed,
        userId === null ? undefined : sql`not exists(
          select 1 from enrolments e
            join cohorts c on c.id = e.cohort_id
           where e.user_id = ${userId}
             and e.status = 'active'
             and c.qualification_id = ${qualifications.id})`,
      ),
    )
    .orderBy(
      sql`${topics.id} is null`,
      asc(topics.sortOrder),
      asc(topics.name),
      asc(topics.id),
      asc(qualifications.title),
    );

  const groups: CatalogueGroup[] = [];
  for (const r of rows) {
    const key = r.topicId ?? null;
    let group = groups.at(-1);
    if (!group || (group.topic?.id ?? null) !== key) {
      group = {
        topic:
          r.topicId && r.topicName
            ? { id: r.topicId, name: r.topicName }
            : null,
        courses: [],
      };
      groups.push(group);
    }
    group.courses.push({
      id: r.id,
      title: r.title,
      nqfLevel: r.nqfLevel,
      kind: r.kind,
      summary: r.summary,
      interested: Boolean(r.interested),
      createdAt: r.createdAt,
      cover: toCover(r.coverKey, r.coverAlt),
      priceCents: r.priceCents,
      priceNote: r.priceNote,
      credits: r.kind === "accredited" ? r.credits : null,
      durationDays: r.durationDays,
      studyMinutes: r.studyMinutes,
    });
  }
  return groups;
}

/** Topic filter value for courses with no topic ("Other courses"). */
export const OTHER_TOPIC = "other";

export type CatalogueFilter = {
  /** Words to find in a course's title or description (any case). */
  q?: string | null;
  /** A topic id, OTHER_TOPIC, or empty for every topic. */
  topic?: string | null;
};

/** The topic chips / picker for a catalogue: one per group, in order. */
export function catalogueTopics(
  groups: CatalogueGroup[],
): { value: string; name: string }[] {
  return groups.map((g) => ({
    value: g.topic?.id ?? OTHER_TOPIC,
    name: g.topic?.name ?? "Other courses",
  }));
}

/**
 * Learn page filtering (design.md §14, 2026-12-03): one topic at a time, and
 * a search that must match every word somewhere in the title or description.
 * Groups left with no courses are dropped.
 */
export function filterCatalogue(
  groups: CatalogueGroup[],
  { q, topic }: CatalogueFilter,
): CatalogueGroup[] {
  const words = (q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return groups
    .filter((g) => !topic || (g.topic?.id ?? OTHER_TOPIC) === topic)
    .map((g) => ({
      ...g,
      courses: g.courses.filter((c) => {
        const text = `${c.title} ${c.summary ?? ""}`.toLowerCase();
        return words.every((w) => text.includes(w));
      }),
    }))
    .filter((g) => g.courses.length > 0);
}

/** Every course once (a course with several topics is in several groups); Browse courses uses it (design.md §14, 2026-12-13). */
export function uniqueCourses(groups: CatalogueGroup[]): CatalogueCourse[] {
  const seen = new Set<string>();
  return groups
    .flatMap((g) => g.courses)
    .filter((c) => !seen.has(c.id) && Boolean(seen.add(c.id)));
}

/** Home's "Featured courses": the newest listed courses (design.md §14, 2026-12-03). */
export function newestCourses(
  groups: CatalogueGroup[],
  limit: number,
): CatalogueCourse[] {
  return uniqueCourses(groups)
    .sort(
      (a, b) =>
        b.createdAt.getTime() - a.createdAt.getTime() ||
        a.title.localeCompare(b.title),
    )
    .slice(0, limit);
}

/** Courses the learner has said they're interested in (Home's Interested tab). */
export function interestedCourses(groups: CatalogueGroup[]): CatalogueCourse[] {
  return uniqueCourses(groups).filter((c) => c.interested);
}

/**
 * Register ("I'm interested") or withdraw interest in a listed course.
 * Idempotent: repeating either does nothing new.
 */
export async function setInterest(
  ctx: ServerCtx,
  actor: AccessContext | null,
  qualificationId: string,
  interested: boolean,
): Promise<void> {
  const a = await authorize(ctx, actor, USER, "learn.courseInterest");
  const [course] = await ctx.db
    .select({ id: qualifications.id })
    .from(qualifications)
    .where(and(eq(qualifications.id, qualificationId), listed));
  if (!course) throw new CatalogueError("That course isn't open right now.");

  const now = ctx.now();
  const changedId = await ctx.db
    .transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: courseInterests.id,
          withdrawnAt: courseInterests.withdrawnAt,
        })
        .from(courseInterests)
        .where(
          and(
            eq(courseInterests.userId, a.userId),
            eq(courseInterests.qualificationId, qualificationId),
          ),
        )
        .for("update");

      let id: string | null = null;
      if (interested) {
        if (!existing) {
          const [row] = await tx
            .insert(courseInterests)
            .values({ userId: a.userId, qualificationId, registeredAt: now })
            .returning({ id: courseInterests.id });
          id = row!.id;
        } else if (existing.withdrawnAt) {
          await tx
            .update(courseInterests)
            .set({ withdrawnAt: null, registeredAt: now })
            .where(eq(courseInterests.id, existing.id));
          id = existing.id;
        }
      } else if (existing && !existing.withdrawnAt) {
        await tx
          .update(courseInterests)
          .set({ withdrawnAt: now })
          .where(eq(courseInterests.id, existing.id));
        id = existing.id;
      }

      if (id) {
        // The sync worker reads the current row when it sends (airtable-mapping.md §1).
        await tx.insert(syncOutbox).values({
          aggregateType: "course_interest",
          aggregateId: id,
          eventType: "course_interest.changed",
          payload: { interested },
        });
      }
      return id;
    })
    .catch((e: unknown) => {
      // Two taps racing to create the same row: the other one won, same result.
      if (isUniqueViolation(e)) return null;
      throw e;
    });

  if (changedId) {
    await writeAudit(ctx, {
      action: interested
        ? "learn.course_interest.registered"
        : "learn.course_interest.withdrawn",
      actorId: a.userId,
      entityType: "course_interest",
      entityId: changedId,
      after: { qualificationId },
    });
  }
}

// ---------------------------------------------------------------------------
// Admin: topics, course listing, interested learners
// ---------------------------------------------------------------------------

export type TopicRow = {
  id: string;
  name: string;
  sortOrder: number;
  courses: number;
};

export async function listTopics(
  ctx: Pick<ServerCtx, "db">,
): Promise<TopicRow[]> {
  return ctx.db
    .select({
      id: topics.id,
      name: topics.name,
      sortOrder: topics.sortOrder,
      // Qualified by hand: Drizzle leaves single-table columns unqualified.
      courses: sql<number>`(select count(*)::int from qualification_topics qt where qt.topic_id = "topics"."id")`,
    })
    .from(topics)
    .orderBy(asc(topics.sortOrder), asc(topics.name));
}

function topicName(name: string) {
  const clean = name.trim();
  if (!clean || clean.length > TOPIC_NAME_MAX)
    throw new CatalogueError(
      `Enter a topic name (up to ${TOPIC_NAME_MAX} characters).`,
    );
  return clean;
}

function topicPosition(sortOrder: number) {
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 999)
    throw new CatalogueError("Enter a position from 0 to 999.");
  return sortOrder;
}

/**
 * Add or rename a topic. Admins order topics by dragging (design.md §14,
 * 2026-12-06), so a new topic goes to the end of the list and a rename keeps
 * its place; `sortOrder` is only set when passed (tests, imports).
 */
export async function saveTopic(
  ctx: ServerCtx,
  actor: AccessContext | null,
  input: { id?: string; name: string; sortOrder?: number },
): Promise<string> {
  const admin = await authorize(ctx, actor, PUBLISHER, "admin.saveTopic");
  const name = topicName(input.name);
  const position =
    input.sortOrder === undefined ? undefined : topicPosition(input.sortOrder);
  try {
    if (input.id) {
      const [row] = await ctx.db
        .update(topics)
        .set(position === undefined ? { name } : { name, sortOrder: position })
        .where(eq(topics.id, input.id))
        .returning({ id: topics.id, sortOrder: topics.sortOrder });
      if (!row) throw new CatalogueError("Topic not found.");
      await writeAudit(ctx, {
        action: "admin.topic.updated",
        actorId: admin.userId,
        entityType: "topic",
        entityId: row.id,
        after: { sortOrder: row.sortOrder },
      });
      return row.id;
    }
    const [last] = await ctx.db
      .select({ max: sql<number | null>`max(${topics.sortOrder})` })
      .from(topics);
    const sortOrder = position ?? (last?.max ?? -1) + 1;
    const [row] = await ctx.db
      .insert(topics)
      .values({ name, sortOrder })
      .returning({ id: topics.id });
    await writeAudit(ctx, {
      action: "admin.topic.created",
      actorId: admin.userId,
      entityType: "topic",
      entityId: row!.id,
      after: { sortOrder },
    });
    return row!.id;
  } catch (e) {
    if (isUniqueViolation(e))
      throw new CatalogueError("A topic with that name already exists.");
    throw e;
  }
}

/**
 * Save the topic order from Admin → Courses (drag and drop, or Move up /
 * Move down; design.md §14, 2026-12-06). `topicIds` must list every topic
 * exactly once; positions become 0, 1, 2… in that order.
 */
export async function reorderTopics(
  ctx: ServerCtx,
  actor: AccessContext | null,
  topicIds: string[],
): Promise<void> {
  const admin = await authorize(ctx, actor, PUBLISHER, "admin.reorderTopics");
  const stale = new CatalogueError(
    "The topic list changed while you were editing. Reload the page and try again.",
  );
  if (new Set(topicIds).size !== topicIds.length) throw stale;
  await ctx.db.transaction(async (tx) => {
    const current = await tx.select({ id: topics.id }).from(topics);
    const known = new Set(current.map((r) => r.id));
    if (
      current.length !== topicIds.length ||
      topicIds.some((id) => !known.has(id))
    )
      throw stale;
    for (const [index, id] of topicIds.entries()) {
      await tx
        .update(topics)
        .set({ sortOrder: index })
        .where(eq(topics.id, id));
    }
  });
  await writeAudit(ctx, {
    action: "admin.topics.reordered",
    actorId: admin.userId,
    entityType: "topic",
    after: { count: topicIds.length },
  });
}

/**
 * Deleting a topic takes it off its courses (qualification_topics cascade);
 * courses with no other topic move to "Other courses".
 */
export async function deleteTopic(
  ctx: ServerCtx,
  actor: AccessContext | null,
  topicId: string,
): Promise<void> {
  const admin = await authorize(ctx, actor, PUBLISHER, "admin.deleteTopic");
  const [row] = await ctx.db
    .delete(topics)
    .where(eq(topics.id, topicId))
    .returning({ id: topics.id });
  if (!row) throw new CatalogueError("Topic not found.");
  await writeAudit(ctx, {
    action: "admin.topic.deleted",
    actorId: admin.userId,
    entityType: "topic",
    entityId: topicId,
  });
}

export type AdminCourseRow = {
  id: string;
  title: string;
  /** Null for short courses (ADR-022), which show a "Short course" chip instead. */
  nqfLevel: number | null;
  kind: CourseKind;
  /**
   * QCTO code shown in the table: the Skills Programme ID (e.g. SP-220373),
   * else the curriculum code. Null for short courses (design.md §14, 2026-12-09).
   */
  qctoCode: string | null;
  /** QCTO credits; 0 for non-accredited short courses (design.md §14, 2026-12-09). */
  credits: number;
  status: "draft" | "active" | "archived";
  archived: boolean;
  /** The course's topics, in topic order; empty = "Other courses". */
  topicIds: string[];
  summary: string | null;
  interested: number;
  /** Course page fields (ADR-023). */
  overview: string | null;
  subtitle: string | null;
  priceCents: number | null;
  priceNote: string | null;
  cover: CourseCover | null;
  /** Fundisa's coding panel on its lessons (design.md §14, 2026-12-11). */
  codingPartner: boolean;
  /** Fundisa's welcome script and its recording (design.md §14, 2026-12-13). */
  welcomeScript: string | null;
  welcome: CourseWelcome | null;
};

export async function listCoursesForAdmin(
  ctx: Pick<ServerCtx, "db">,
): Promise<AdminCourseRow[]> {
  const rows = await ctx.db
    .select({
      id: qualifications.id,
      title: qualifications.title,
      nqfLevel: qualifications.nqfLevel,
      kind: qualifications.kind,
      skillsProgrammeId: qualifications.skillsProgrammeId,
      curriculumCode: qualifications.curriculumCode,
      credits: qualifications.credits,
      status: qualifications.status,
      archivedAt: qualifications.archivedAt,
      topicIds: sql<
        string[]
      >`coalesce((select json_agg(qt.topic_id order by t.sort_order, t.name)
        from qualification_topics qt join topics t on t.id = qt.topic_id
        where qt.qualification_id = "qualifications"."id"), '[]'::json)`,
      summary: qualifications.summary,
      overview: qualifications.overview,
      subtitle: qualifications.subtitle,
      priceCents: qualifications.priceCents,
      priceNote: qualifications.priceNote,
      codingPartner: qualifications.codingPartner,
      welcomeScript: qualifications.welcomeScript,
      welcomeKey: qualifications.welcomeAudioKey,
      welcomeSeconds: qualifications.welcomeAudioSeconds,
      coverKey: qualifications.coverBlobKey,
      coverAlt: qualifications.coverAlt,
      interested: sql<number>`(select count(*)::int from course_interests ci
        where ci.qualification_id = "qualifications"."id" and ci.withdrawn_at is null)`,
    })
    .from(qualifications)
    .orderBy(asc(qualifications.title));
  return rows.map(
    ({
      archivedAt,
      coverKey,
      coverAlt,
      welcomeKey,
      welcomeSeconds,
      skillsProgrammeId,
      curriculumCode,
      credits,
      ...r
    }) => {
      const accredited = r.kind === "accredited";
      return {
        ...r,
        qctoCode: accredited ? (skillsProgrammeId ?? curriculumCode) : null,
        credits: accredited ? (credits ?? 0) : 0,
        cover: toCover(coverKey, coverAlt),
        welcome: toWelcome(r.id, { script: r.welcomeScript, key: welcomeKey, seconds: welcomeSeconds }),
        archived: archivedAt !== null,
      };
    },
  );
}

/**
 * Trimmed description and checked topics for a course card (shared by listing
 * and publish). Returns the topic ids in topic order, without repeats.
 */
async function checkListing(
  ctx: Pick<ServerCtx, "db">,
  input: { topicIds: string[]; summary: string },
): Promise<{ summary: string; topicIds: string[] }> {
  const summary = input.summary.trim().replace(/\s+/g, " ");
  if (summary.length > SUMMARY_MAX)
    throw new CatalogueError(
      `Keep the description to ${SUMMARY_MAX} characters or fewer.`,
    );
  const wanted = [...new Set(input.topicIds)];
  if (wanted.length === 0) return { summary, topicIds: [] };
  const found = await ctx.db
    .select({ id: topics.id })
    .from(topics)
    .where(inArray(topics.id, wanted))
    .orderBy(asc(topics.sortOrder), asc(topics.name));
  if (found.length !== wanted.length)
    throw new CatalogueError("Topic not found. Reload the page and try again.");
  return { summary, topicIds: found.map((t) => t.id) };
}

type Tx = Parameters<Parameters<ServerCtx["db"]["transaction"]>[0]>[0];

/** Replace a course's topics and its card description (inside a transaction). */
async function saveListing(
  tx: Tx,
  qualificationId: string,
  listing: { summary: string; topicIds: string[] },
  extra: { status?: "active" } = {},
): Promise<boolean> {
  const [row] = await tx
    .update(qualifications)
    .set({
      ...extra,
      // Deprecated column, kept in step for the previous deploy (see schema).
      topicId: listing.topicIds[0] ?? null,
      summary: listing.summary || null,
    })
    .where(eq(qualifications.id, qualificationId))
    .returning({ id: qualifications.id });
  if (!row) return false;
  await tx
    .delete(qualificationTopics)
    .where(eq(qualificationTopics.qualificationId, qualificationId));
  if (listing.topicIds.length > 0)
    await tx
      .insert(qualificationTopics)
      .values(
        listing.topicIds.map((topicId) => ({ qualificationId, topicId })),
      );
  return true;
}

export async function setCourseListing(
  ctx: ServerCtx,
  actor: AccessContext | null,
  input: { qualificationId: string; topicIds: string[]; summary: string },
): Promise<void> {
  const admin = await authorize(
    ctx,
    actor,
    PUBLISHER,
    "admin.setCourseListing",
  );
  const listing = await checkListing(ctx, input);
  const saved = await ctx.db.transaction((tx) =>
    saveListing(tx, input.qualificationId, listing),
  );
  if (!saved) throw new CatalogueError("Course not found.");
  await writeAudit(ctx, {
    action: "admin.course.listing_updated",
    actorId: admin.userId,
    entityType: "qualification",
    entityId: input.qualificationId,
    after: {
      topicIds: listing.topicIds,
      hasSummary: listing.summary.length > 0,
    },
  });
}

/**
 * Publish (list on Learn) or unpublish a course (design.md §14, 2026-12-03).
 * SDP admins and super admins. Publishing saves the card's topic and description too.
 * Only the listing changes: lessons still open to learners one by one as
 * they are approved (ADR-019), and enrolments are never touched.
 */
export async function setCoursePublished(
  ctx: ServerCtx,
  actor: AccessContext | null,
  input:
    | {
        qualificationId: string;
        published: true;
        topicIds: string[];
        summary: string;
      }
    | { qualificationId: string; published: false },
): Promise<void> {
  const admin = await authorize(
    ctx,
    actor,
    PUBLISHER,
    "admin.setCoursePublished",
  );
  const [course] = await ctx.db
    .select({
      id: qualifications.id,
      status: qualifications.status,
      archivedAt: qualifications.archivedAt,
    })
    .from(qualifications)
    .where(eq(qualifications.id, input.qualificationId));
  if (!course) throw new CatalogueError("Course not found.");
  if (course.archivedAt || course.status === "archived")
    throw new CatalogueError("This course is archived and can't be listed.");

  if (input.published) {
    const listing = await checkListing(ctx, input);
    await ctx.db.transaction((tx) =>
      saveListing(tx, course.id, listing, { status: "active" }),
    );
    await writeAudit(ctx, {
      action: "admin.course.published",
      actorId: admin.userId,
      entityType: "qualification",
      entityId: course.id,
      after: {
        previousStatus: course.status,
        status: "active",
        topicIds: listing.topicIds,
        hasSummary: listing.summary.length > 0,
      },
    });
  } else {
    await ctx.db
      .update(qualifications)
      .set({ status: "draft" })
      .where(eq(qualifications.id, course.id));
    await writeAudit(ctx, {
      action: "admin.course.unpublished",
      actorId: admin.userId,
      entityType: "qualification",
      entityId: course.id,
      after: { previousStatus: course.status, status: "draft" },
    });
  }
}

export type InterestedLearner = {
  userId: string;
  name: string;
  registeredAt: Date;
};

/** Learners with current interest in a course, newest first. SDP admin only. */
export async function listInterestedLearners(
  ctx: ServerCtx,
  actor: AccessContext | null,
  qualificationId: string,
): Promise<InterestedLearner[]> {
  await authorize(ctx, actor, ADMIN, "admin.listInterestedLearners");
  return ctx.db
    .select({
      userId: users.id,
      name: users.displayName,
      registeredAt: courseInterests.registeredAt,
    })
    .from(courseInterests)
    .innerJoin(users, eq(users.id, courseInterests.userId))
    .where(
      and(
        eq(courseInterests.qualificationId, qualificationId),
        isNull(courseInterests.withdrawnAt),
      ),
    )
    .orderBy(desc(courseInterests.registeredAt));
}
