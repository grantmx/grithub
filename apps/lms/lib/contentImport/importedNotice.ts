/**
 * The upload confirmation carried from Staff → Import a course to the course's
 * edit page (design.md §14, 2027-01-01). Only flags and a count travel in the
 * URL; the page takes the course title from the database.
 */
export interface ImportedNotice {
  update: boolean;
  shortCourse: boolean;
  keptLmsEdits: number;
}

export function importedCourseHref(
  qualificationId: string,
  notice: ImportedNotice,
): string {
  const query = new URLSearchParams({
    imported: notice.update ? "update" : "new",
    type: notice.shortCourse ? "short" : "programme",
    kept: String(notice.keptLmsEdits),
  });
  return `/admin/courses/${qualificationId}/edit?${query}`;
}

export function readImportedNotice(params: {
  imported?: string;
  type?: string;
  kept?: string;
}): ImportedNotice | null {
  if (params.imported !== "new" && params.imported !== "update") return null;
  const kept = Number(params.kept);
  return {
    update: params.imported === "update",
    shortCourse: params.type === "short",
    keptLmsEdits: Number.isSafeInteger(kept) && kept > 0 ? kept : 0,
  };
}
