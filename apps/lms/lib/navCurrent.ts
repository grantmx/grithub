/** Whether `pathname` is `path` itself or a page under it. */
function matches(pathname: string, path: string, exact: boolean): boolean {
  return pathname === path || (!exact && pathname.startsWith(`${path}/`));
}

/**
 * Whether a shell link is the current page. A link also covers the pages
 * under it ("/messages" for "/messages/c/1") unless `exact`, and gives way to
 * a more specific shell link that matches: on "/messages/help/new" only Help
 * is current, not Messages too.
 */
export function isNavCurrent(
  pathname: string,
  href: string,
  exact = false,
  excludes: readonly string[] = [],
): boolean {
  const path = href.split("?")[0] ?? href;
  if (!matches(pathname, path, exact)) return false;
  return !excludes.some((e) => matches(pathname, e.split("?")[0] ?? e, false));
}

/** The other shell links that sit under `href` (the ones it gives way to). */
export function navExcludes(href: string, all: readonly string[]): string[] {
  const path = href.split("?")[0] ?? href;
  if (path === "/") return [];
  return all.filter(
    (h) => h !== href && (h.split("?")[0] ?? h).startsWith(`${path}/`),
  );
}
