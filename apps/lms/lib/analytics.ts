/**
 * Google Analytics in the browser (design.md §14, 2026-12-27). Nothing is
 * loaded or sent until the visitor allows analytics in the c15t banner, and
 * only on measured pages (lib/analyticsPaths.ts). No personal data: events
 * carry course ids, titles, prices and the order reference.
 */
import { cleanLocation, cleanReferrer, isMeasuredPath } from "./analyticsPaths";

export type EventParams = Record<string, unknown>;
export type AnalyticsState = { gaId: string; analytics: boolean; marketing: boolean };

type Pending = { name: string; params: EventParams; onceKey?: string; path: string };

/** c15t already declares `window.dataLayer` and `window.gtag`; this is the shape used here. */
type GtagWindow = { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
const gtagWindow = () => window as unknown as GtagWindow;

let state: AnalyticsState | null = null;
let loadedId: string | null = null;
let pending: Pending[] = [];

const disableFlag = (gaId: string) => `ga-disable-${gaId}`;
/** Google's own opt-out switch: while true, gtag.js sends nothing. */
function setDisabled(gaId: string, disabled: boolean) {
  (window as unknown as Record<string, unknown>)[disableFlag(gaId)] = disabled;
}

const adConsent = (granted: boolean) => {
  const value = granted ? "granted" : "denied";
  return { ad_storage: value, ad_user_data: value, ad_personalization: value };
};

const pageFields = () => ({
  page_location: cleanLocation(window.location.href),
  page_referrer: cleanReferrer(document.referrer, window.location.origin),
});

function load(next: AnalyticsState) {
  const w = gtagWindow();
  w.dataLayer = w.dataLayer ?? [];
  const gtag: (...args: unknown[]) => void = function gtag() {
    // gtag.js only reads real `arguments` objects, not arrays.
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer?.push(arguments);
  };
  w.gtag = gtag;
  gtag("consent", "default", { analytics_storage: "granted", ...adConsent(next.marketing) });
  gtag("js", new Date());
  gtag("config", next.gaId, { send_page_view: false, ...pageFields() });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(next.gaId)}`;
  document.head.appendChild(script);
  loadedId = next.gaId;
}

/** Removes Google's cookies after consent is withdrawn (host and parent domains). */
function clearGoogleCookies() {
  const host = window.location.hostname.split(".");
  const domains = ["", ...host.map((_, i) => `.${host.slice(i).join(".")}`)];
  for (const cookie of document.cookie.split(";")) {
    const name = cookie.split("=")[0]?.trim();
    if (!name || !/^(_ga|_gid|_gcl)/.test(name)) continue;
    for (const domain of domains) {
      document.cookie = `${name}=; Max-Age=0; path=/${domain ? `; domain=${domain}` : ""}`;
    }
  }
}

function sent(onceKey: string): boolean {
  try {
    return window.localStorage.getItem(`ga:${onceKey}`) !== null;
  } catch {
    return false;
  }
}

function send(event: Pending) {
  if (event.onceKey) {
    if (sent(event.onceKey)) return;
    try {
      window.localStorage.setItem(`ga:${event.onceKey}`, "1");
    } catch {
      // Storage blocked: GA4 still ignores a repeated transaction_id.
    }
  }
  gtagWindow().gtag?.("event", event.name, { ...event.params, ...pageFields() });
}

function ready(): boolean {
  return Boolean(state?.analytics) && isMeasuredPath(window.location.pathname);
}

/** Records an event on the current page; held until analytics is allowed. */
export function track(name: string, params: EventParams = {}, onceKey?: string) {
  const event = { name, params, onceKey, path: window.location.pathname };
  if (ready()) send(event);
  else pending.push(event);
}

/** Call on every route change and consent change. Returns whether a page view was possible. */
export function syncAnalytics(next: AnalyticsState) {
  const had = state?.analytics ?? false;
  state = next;
  const path = window.location.pathname;
  const allowed = next.analytics && isMeasuredPath(path);
  setDisabled(next.gaId, !allowed);
  if (had && !next.analytics) clearGoogleCookies();
  if (loadedId) {
    gtagWindow().gtag?.("consent", "update", {
      analytics_storage: next.analytics ? "granted" : "denied",
      ...adConsent(next.analytics && next.marketing),
    });
  }
  // Events belong to the page they happened on.
  pending = pending.filter((e) => e.path === path);
  if (!allowed) return;
  if (!loadedId) load(next);
  gtagWindow().gtag?.("set", pageFields());
}

export function trackPageView() {
  if (!ready()) return;
  gtagWindow().gtag?.("event", "page_view", { ...pageFields(), page_title: document.title });
  pending.splice(0).forEach(send);
}

/** Stops everything when leaving for a page that isn't measured. */
export function pauseAnalytics(gaId: string) {
  setDisabled(gaId, true);
}
