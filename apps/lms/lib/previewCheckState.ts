/**
 * Where course preview keeps its section-check card between renders
 * (2026-12-15): a short-lived cookie for that one lesson, instead of the
 * page's query string. Changing the query string remounts the page, which
 * stopped Fundisa mid-sentence; a cookie plus a refresh of the same URL
 * updates the card in place. Nothing is saved on the server.
 *
 * Fields as before: `q` pool position, `t` try number, `n` the nonce that
 * fixed the option order and tokens, `a` the chosen token. previewCheck
 * validates every one, so a tampered cookie only shows question 1.
 */
export type PreviewCheckState = { q?: string; t?: string; n?: string; a?: string };

const FIELDS = ["q", "t", "n", "a"] as const;

/** Longest value kept per field (tokens are well under this). */
const MAX = 200;

/** How long the card's state lasts: enough for one look at a lesson. */
export const PREVIEW_CHECK_MAX_AGE_S = 60 * 60;

export const previewCheckCookie = (sectionId: string) =>
  `preview-check-${sectionId}`;

export function encodePreviewCheck(state: PreviewCheckState): string {
  const p = new URLSearchParams();
  for (const k of FIELDS) {
    const v = state[k];
    if (typeof v === "string" && v.length > 0) p.set(k, v.slice(0, MAX));
  }
  return p.toString();
}

export function decodePreviewCheck(raw: string | undefined): PreviewCheckState {
  if (!raw) return {};
  let p: URLSearchParams;
  try {
    p = new URLSearchParams(raw);
  } catch {
    return {};
  }
  const out: PreviewCheckState = {};
  for (const k of FIELDS) {
    const v = p.get(k);
    if (v) out[k] = v.slice(0, MAX);
  }
  return out;
}
