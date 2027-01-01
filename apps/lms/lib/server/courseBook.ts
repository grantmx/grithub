import { and, asc, eq, inArray } from "drizzle-orm";
import { courseBooks, libraryResources, qualifications } from "db";
import type { AccessContext } from "@/lib/access";
import { fileTypeForMime, fileTypeOf } from "@/lib/library";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import { CatalogueError, PUBLISHER } from "./catalogue";
import type { ServerCtx } from "./context";

/**
 * A course's digital book (design.md §14, 2027-01-01): one library file or
 * link per course, chosen on the course's admin page. The button opens it
 * through /library/:id/…, so opens are counted like any library item.
 */

const BOOK_KINDS = ["document", "link"] as const;

/** Where the "Digital book" button goes; null when the course has none or its item is hidden. */
export async function courseBookHref(ctx: Pick<ServerCtx, "db">, qualificationId: string): Promise<string | null> {
  const [r] = await ctx.db
    .select({
      id: libraryResources.id,
      kind: libraryResources.kind,
      fileName: libraryResources.fileName,
      storageKey: libraryResources.storageKey,
      contentType: libraryResources.contentType,
    })
    .from(courseBooks)
    .innerJoin(libraryResources, eq(libraryResources.id, courseBooks.resourceId))
    .where(and(eq(courseBooks.qualificationId, qualificationId), eq(libraryResources.published, true)));
  if (!r) return null;
  if (r.kind === "link") return `/library/${r.id}/open`;
  const type = fileTypeOf(r.fileName ?? r.storageKey ?? "") ?? fileTypeForMime(r.contentType);
  // Files the browser can't show (Word, EPUB) download instead.
  return `/library/${r.id}/${type?.viewable ? "view" : "download"}`;
}

export type CourseBookPanel = {
  selectedId: string | null;
  choices: { id: string; title: string; published: boolean }[];
};

export async function courseBookPanel(
  ctx: ServerCtx,
  actor: AccessContext | null,
  qualificationId: string,
): Promise<CourseBookPanel> {
  await authorize(ctx, actor, PUBLISHER, "admin.courseBook");
  const [choices, [current]] = await Promise.all([
    ctx.db
      .select({ id: libraryResources.id, title: libraryResources.title, published: libraryResources.published })
      .from(libraryResources)
      .where(inArray(libraryResources.kind, [...BOOK_KINDS]))
      .orderBy(asc(libraryResources.title)),
    ctx.db
      .select({ resourceId: courseBooks.resourceId })
      .from(courseBooks)
      .where(eq(courseBooks.qualificationId, qualificationId)),
  ]);
  return { selectedId: current?.resourceId ?? null, choices };
}

/** Choose (or, with null, remove) the course's digital book. */
export async function setCourseBook(
  ctx: ServerCtx,
  actor: AccessContext | null,
  input: { qualificationId: string; resourceId: string | null },
): Promise<void> {
  const admin = await authorize(ctx, actor, PUBLISHER, "admin.setCourseBook");
  const [q] = await ctx.db
    .select({ id: qualifications.id })
    .from(qualifications)
    .where(eq(qualifications.id, input.qualificationId));
  if (!q) throw new CatalogueError("Course not found.");
  if (input.resourceId) {
    const [item] = await ctx.db
      .select({ id: libraryResources.id })
      .from(libraryResources)
      .where(and(eq(libraryResources.id, input.resourceId), inArray(libraryResources.kind, [...BOOK_KINDS])));
    if (!item) throw new CatalogueError("That library item can't be a digital book. Reload the page and try again.");
  }
  await ctx.db.transaction(async (tx) => {
    await tx.delete(courseBooks).where(eq(courseBooks.qualificationId, input.qualificationId));
    if (input.resourceId)
      await tx.insert(courseBooks).values({ qualificationId: input.qualificationId, resourceId: input.resourceId });
  });
  await writeAudit(ctx, {
    action: "admin.course.book_updated",
    actorId: admin.userId,
    entityType: "qualification",
    entityId: input.qualificationId,
    after: { resourceId: input.resourceId },
  });
}
