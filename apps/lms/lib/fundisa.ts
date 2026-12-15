import type { CloudThemeConfig, OrbSignal } from "orb-ui";

/**
 * Fundisa: the GRIT Hub voice that reads lessons aloud today and becomes the
 * LMS's AI later (design.md §14, 2026-12-10). One place for its look and the
 * pure helpers behind the orb player (components/learn/FundisaOrb.tsx).
 *
 * The name is not shown to learners yet (design decision 2026-12-10).
 */

/** orb-ui `cloud` theme, `calm` preset, recoloured GRIT ocean (deep) → ice (highlight). */
export const FUNDISA_ORB_THEME: CloudThemeConfig = {
  name: "cloud",
  preset: "calm",
  appearance: {
    deepColor: "#2f5672", // ocean, darkened
    upperColor: "#4c7b9a", // apps/web --ocean
    lowerColor: "#9db9cc", // ocean → ice
    highlightColor: "#dfe9ef", // apps/web --ice
    launchColor: "#3d6683",
    spinnerColor: "#6f97b2",
  },
  // Calm at rest, clearly alive while talking (design.md §14, 2026-12-10).
  // The calm preset smooths speech into a slow drift (swell 1.1, 350/600 ms
  // follow); these speaking values sit near orb-ui's "expressive" preset.
  geometry: {
    speakingMaxScale: 1.4, // calm 1.1 · expressive 1.32
  },
  motion: {
    responseExponent: 0.8, // < 1 lifts quieter syllables; calm 1.2
    activityRiseMs: 80, // follows each syllable; calm 350
    activityFallMs: 200, // calm 600
    speakingBaseSpeed: 1.8, // swirl while talking; calm 1.1
    speakingSpeedRange: 1.8, // calm 0.7
  },
};

/** Orb size in px: laptop and phone, both in the bottom-right corner (design decision 2026-12-10). */
export const ORB_SIZE = { wide: 300, corner: 72 } as const;

/** Laptop width (the shell's 900px breakpoint): the large (300px) orb. */
export const ORB_LARGE_QUERY = "(min-width: 900px)";

/** The ↺ button jumps back this far. */
export const SKIP_BACK_SECONDS = 10;

export type OrbPhase =
  | "rest"
  | "loading"
  | "playing"
  | "paused"
  | "unavailable";

/**
 * What the orb shows. The cloud theme shrinks to a dot when idle, so at rest
 * (and paused) it sits in its quiet listening state with no sound; while the
 * audio plays it speaks at the measured loudness.
 */
export function orbSignal(phase: OrbPhase, level: number): OrbSignal {
  switch (phase) {
    case "playing":
      return { state: "speaking", outputVolume: clamp01(level) };
    case "loading":
      return { state: "thinking" };
    default:
      return { state: "listening", inputVolume: 0 };
  }
}

/**
 * Loudness 0–1 from an AnalyserNode's time-domain bytes (silence = 128).
 * Speech RMS rarely passes ~0.3, so it is scaled up to use the orb's range.
 */
export function levelFromSamples(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = (samples[i]! - 128) / 128;
    sum += v * v;
  }
  return clamp01(Math.sqrt(sum / samples.length) * 3);
}

/**
 * A speech-like loudness for when the audio can't be measured (a storage
 * link without CORS): syllable-rate wobble over a slower phrase swell.
 */
export function simulatedLevel(ms: number): number {
  const t = ms / 1000;
  const syllables = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 4.2);
  const words = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 1.3 + 1);
  const phrase = 0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 0.23);
  return clamp01(0.15 + 0.55 * syllables * words * phrase);
}

/** Where ↺ lands: never before the start. */
export function skipBack(
  currentTime: number,
  seconds = SKIP_BACK_SECONDS,
): number {
  return Math.max(0, currentTime - seconds);
}

/** Screen-reader length, e.g. "1 minute 32 seconds" or "2 minutes". */
export function spokenDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (m === 0) return part(r, "second");
  return r === 0
    ? part(m, "minute")
    : `${part(m, "minute")} ${part(r, "second")}`;
}

/** True for a path on this site, whose loudness the browser may measure without CORS. */
export function isSameOrigin(src: string): boolean {
  return src.startsWith("/") && !src.startsWith("//");
}

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

/**
 * sessionStorage key marking that this audio has already started in this
 * browser tab (design.md §14, 2026-12-15): autoplay happens once per tab, so
 * a refresh or any reload of the page never makes Fundisa start again.
 * Pressing the orb still plays. A file's key includes its ?v= version, so a
 * new recording counts as new audio.
 */
export function autoplayedKey(
  source: { kind: "file"; src: string } | { kind: "narration"; narrationId: string },
): string {
  return source.kind === "file"
    ? `fundisa-autoplayed:file:${source.src}`
    : `fundisa-autoplayed:narration:${source.narrationId}`;
}
