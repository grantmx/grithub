/**
 * How a course's listing state reads on Admin → Courses and its edit page.
 * Short labels so the table's Status column stays narrow (design.md §14,
 * 2026-12-09); only Listed courses show on Learn.
 */
export const COURSE_STATUS = {
  draft: "Draft",
  active: "Listed",
  archived: "Archived",
} as const;
