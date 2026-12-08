/**
 * Learner sidebar collapsed to icons on laptops (design.md §14, 2026-11-14).
 * A per-browser cookie set by the client (components/NavDrawer.tsx) and read
 * by the learner layout, so the first render already has the right width.
 */
export const NAV_COLLAPSED_COOKIE = "lms_nav_collapsed";

/**
 * Course pages (a course, its sections, discussions, assessments, and the
 * staff course preview) open with the sidebar collapsed to the icon rail to
 * give the lesson room (design.md §14, 2026-12-08). The saved preference is
 * left alone; other pages keep it.
 */
export function isCourseView(pathname: string): boolean {
  return /^\/learn\/.+/.test(pathname) || /^\/preview\/.+/.test(pathname);
}
