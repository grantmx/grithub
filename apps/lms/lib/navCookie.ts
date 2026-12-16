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
 *
 * The catalogue (/learn/courses) and the public course and bundle pages
 * under it also live under /learn (2026-12-15, 2026-12-16) but are not lessons: they keep the full sidebar.
 */
const FULL_SIDEBAR = /^\/learn\/courses(\/|$)/;

export function isCourseView(pathname: string): boolean {
  if (FULL_SIDEBAR.test(pathname)) return false;
  return /^\/learn\/.+/.test(pathname) || /^\/preview\/.+/.test(pathname);
}
