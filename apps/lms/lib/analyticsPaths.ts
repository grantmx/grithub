/**
 * Which LMS pages Google Analytics may see, and what it is told about them
 * (design.md §14, 2026-12-27). Only the buying journey is measured: learning,
 * assessment, staff and admin pages never are. Addresses that carry a sign-in
 * or claim token (/setup/:token, /auth/…, /claim/:code) are not on the list.
 */
const MEASURED: readonly RegExp[] = [
  /^\/learn\/courses(\/.*)?$/,
  /^\/signup(\/check-email)?$/,
  /^\/setup$/,
  /^\/checkout\/(course|bundle)\/[^/]+$/,
  /^\/orders\/[^/]+(\/pay)?$/,
];

/** Campaign parameters are the only part of a query string that is passed on. */
const CAMPAIGN_PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "gbraid", "wbraid"];

export function isMeasuredPath(pathname: string): boolean {
  return MEASURED.some((rule) => rule.test(pathname));
}

/** The address sent to Google: no order ids, no query beyond campaign tags, no fragment. */
export function cleanLocation(href: string): string {
  const url = new URL(href);
  const path = url.pathname.replace(/^\/orders\/[^/]+/, "/orders/order");
  const query = new URLSearchParams();
  for (const name of CAMPAIGN_PARAMS) {
    const value = url.searchParams.get(name);
    if (value) query.set(name, value);
  }
  const search = query.toString();
  return `${url.origin}${path}${search ? `?${search}` : ""}`;
}

/** The referrer sent to Google: cleaned for a measured LMS page, otherwise the site only. */
export function cleanReferrer(referrer: string, origin: string): string {
  if (!referrer) return "";
  const url = new URL(referrer);
  return url.origin === origin && isMeasuredPath(url.pathname) ? cleanLocation(referrer) : `${url.origin}/`;
}
