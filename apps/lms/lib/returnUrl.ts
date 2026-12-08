/**
 * Where a form post goes back to, with a status for the page to show.
 *
 * Next.js falls back to a plain browser redirect when it can't stream the
 * target page with the action response. If the new URL then differs from the
 * page that is open only in its #hash (approve item A, then item B: both go
 * to `?done=approved`, only the #item-… anchor changes), the browser just
 * scrolls: no reload, and the old page stays on screen. So the anchor is also
 * put in the query (`at=`), which makes each redirect a real navigation.
 */
export function withParam(path: string, key: string, value: string): string {
  const [base, hash] = path.split("#");
  const sep = base!.includes("?") ? "&" : "?";
  return `${base}${sep}${key}=${encodeURIComponent(value)}${hash ? `#${hash}` : ""}`;
}

/** `to` with `key=value`, plus `at=<anchor>` when `to` ends in a #anchor. */
export function returnUrl(to: string, key: string, value: string): string {
  const hash = to.split("#")[1];
  const url = withParam(to, key, value);
  return hash ? withParam(url, "at", hash) : url;
}
