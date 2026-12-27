/**
 * HTTP security headers for every LMS response (next.config.ts). Kept here,
 * not inline in the config, so test/securityHeaders.test.ts can check them.
 *
 * Content-Security-Policy notes:
 * - script-src needs 'unsafe-inline': Next.js App Router streams its RSC
 *   payload in inline <script> tags, and nonces would force every page to
 *   render dynamically. XSS is mitigated at the source instead: Markdown is a
 *   restricted subset with no raw HTML (lib/markdown.tsx), React escapes all
 *   text, and the app never injects raw HTML (checked by the test).
 * - Mux (hosted audio/video): player assets are bundled; playback streams
 *   from *.mux.com, posters from image.mux.com, Mux Data beacons to litix.io.
 *   hls.js runs in a blob: worker.
 * - Vercel Blob: browsers upload evidence and learner guides straight to
 *   vercel.com/api/blob; evidence images load from signed links on
 *   *.blob.vercel-storage.com (via /evidence/:id redirects); section
 *   narration MP3s play from signed links there too (media-src).
 * - form-action: the checkout form posts to PayFast's hosted payment page
 *   (ADR-024), which may move on within PayFast's own domains.
 * - frame-src: only the library's video players (design.md §14,
 *   2026-12-15): YouTube's privacy-enhanced no-cookie player and Vimeo's
 *   player (dnt=1). They load only after the learner presses play.
 * - Google Analytics (design.md §14, 2026-12-27): gtag.js loads from
 *   googletagmanager.com after consent and reports to Google's analytics and,
 *   with marketing consent, ad domains.
 * - img-src allows any https: image because staff-authored Markdown may
 *   reference images by https URL (lib/markdown.tsx only allows https or /).
 */

type Header = { key: string; value: string };

/** The only pages the LMS may frame: library video players. */
export const LIBRARY_PLAYERS = ["https://www.youtube-nocookie.com", "https://player.vimeo.com"];

export function contentSecurityPolicy(opts: { dev: boolean }): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      "'unsafe-inline'",
      "https://www.googletagmanager.com",
      ...(opts.dev ? ["'unsafe-eval'"] : []),
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", "https:"],
    "font-src": ["'self'", "data:"],
    "media-src": [
      "'self'",
      "blob:",
      "https://*.mux.com",
      "https://*.blob.vercel-storage.com",
    ],
    "connect-src": [
      "'self'",
      "https://*.mux.com",
      "https://*.litix.io",
      "https://vercel.com/api/blob/",
      "https://*.blob.vercel-storage.com",
      "https://*.googletagmanager.com",
      "https://*.google-analytics.com",
      "https://*.analytics.google.com",
      "https://*.g.doubleclick.net",
      "https://*.google.com",
      "https://*.google.co.za",
      ...(opts.dev ? ["ws:"] : []),
    ],
    "worker-src": ["'self'", "blob:"],
    "frame-src": LIBRARY_PLAYERS,
    "frame-ancestors": ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": [
      "'self'",
      "https://www.payfast.co.za",
      "https://sandbox.payfast.co.za",
      "https://*.payfast.co.za",
      "https://*.payfast.io",
    ],
    "manifest-src": ["'self'"],
  };
  const parts = Object.entries(directives).map(
    ([k, v]) => `${k} ${v.join(" ")}`,
  );
  if (!opts.dev) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

export function securityHeaders(opts: { dev: boolean }): Header[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(opts) },
    // Two years; browsers only honour it over HTTPS (ignored on localhost).
    {
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains",
    },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
    {
      key: "Permissions-Policy",
      value: [
        "camera=()",
        "microphone=()",
        "geolocation=()",
        "payment=()",
        "usb=()",
        "serial=()",
        "bluetooth=()",
        "browsing-topics=()",
        // Library video players may go full screen (design.md §14, 2026-12-15).
        `fullscreen=(self ${LIBRARY_PLAYERS.map((o) => `"${o}"`).join(" ")})`,
        "publickey-credentials-get=(self)",
        "publickey-credentials-create=(self)",
      ].join(", "),
    },
  ];
}

/**
 * Course and bundle covers may be shown by the marketing site on the same
 * registrable domain (grithub.org.za program cards, 2026-12-16), so they are
 * same-site rather than same-origin. Everything else stays same-origin.
 */
export const CROSS_SITE_IMAGE_PATHS = [
  "/learn/courses/:courseId/cover",
  "/learn/courses/bundles/:bundleId/cover",
] as const;

export const SHARED_IMAGE_HEADERS: Header[] = [
  { key: "Cross-Origin-Resource-Policy", value: "same-site" },
];

/**
 * The practice endpoint (ADR-027) is called from pages on other origins
 * (localhost, GitHub Pages). CORS itself is set by the route handler.
 */
export const PRACTICE_PATHS = ["/api/practice", "/api/practice/:path*"] as const;

export const PRACTICE_HEADERS: Header[] = [
  { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
];

/** Pages that must never be stored by browsers or shared caches (papers, results, staff views). */
export const NO_STORE_PATHS = [
  "/learn/attempt/:path*",
  "/learn/assessment/:path*",
  "/staff/:path*",
  "/admin/:path*",
  "/account/:path*",
  "/evidence/:path*",
  "/setup/:path*",
] as const;
