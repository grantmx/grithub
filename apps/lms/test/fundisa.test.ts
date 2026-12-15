import { courseWelcomePath } from "@/lib/courseWelcome";
import { describe, expect, it } from "vitest";
import {
  FUNDISA_ORB_THEME,
  autoplayedKey,
  isSameOrigin,
  levelFromSamples,
  orbSignal,
  simulatedLevel,
  skipBack,
  spokenDuration,
} from "@/lib/fundisa";

// The narration orb and Fundisa intro (design.md §14, 2026-12-10).
describe("Fundisa orb helpers", () => {
  it("rests in the quiet listening state and speaks at the measured loudness while playing", () => {
    // The cloud theme shrinks to a dot when idle, so idle is never used.
    for (const phase of ["rest", "paused", "unavailable"] as const) {
      expect(orbSignal(phase, 0.8)).toEqual({
        state: "listening",
        inputVolume: 0,
      });
    }
    expect(orbSignal("loading", 0.8)).toEqual({ state: "thinking" });
    expect(orbSignal("playing", 0.4)).toEqual({
      state: "speaking",
      outputVolume: 0.4,
    });
    expect(orbSignal("playing", 7)).toEqual({
      state: "speaking",
      outputVolume: 1,
    });
    expect(orbSignal("playing", Number.NaN)).toEqual({
      state: "speaking",
      outputVolume: 0,
    });
  });

  it("measures loudness from analyser bytes (128 = silence)", () => {
    expect(levelFromSamples([])).toBe(0);
    expect(levelFromSamples(new Uint8Array(512).fill(128))).toBe(0);
    const quiet = Uint8Array.from({ length: 512 }, (_, i) =>
      i % 2 ? 136 : 120,
    );
    const loud = Uint8Array.from({ length: 512 }, (_, i) => (i % 2 ? 200 : 56));
    expect(levelFromSamples(quiet)).toBeGreaterThan(0);
    expect(levelFromSamples(loud)).toBeGreaterThan(levelFromSamples(quiet));
    expect(
      levelFromSamples(
        Uint8Array.from({ length: 8 }, (_, i) => (i % 2 ? 255 : 0)),
      ),
    ).toBe(1);
  });

  it("simulates a speech-like level within range when the audio can't be measured", () => {
    const levels = Array.from({ length: 200 }, (_, i) =>
      simulatedLevel(i * 37),
    );
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(0.15);
    expect(Math.max(...levels)).toBeLessThanOrEqual(1);
    expect(new Set(levels.map((l) => l.toFixed(2))).size).toBeGreaterThan(10);
  });

  it("goes back 10 seconds, never before the start", () => {
    expect(skipBack(42)).toBe(32);
    expect(skipBack(4)).toBe(0);
  });

  it("speaks durations for screen readers", () => {
    expect(spokenDuration(2)).toBe("2 seconds");
    expect(spokenDuration(60)).toBe("1 minute");
    expect(spokenDuration(92)).toBe("1 minute 32 seconds");
    expect(spokenDuration(121)).toBe("2 minutes 1 second");
  });

  it("measures only same-site audio without a CORS check", () => {
    expect(isSameOrigin(courseWelcomePath("11111111-1111-4111-8111-111111111111", "abc"))).toBe(true);
    expect(isSameOrigin("//evil.example/a.mp3")).toBe(false);
    expect(isSameOrigin("https://x.blob.vercel-storage.com/a.mp3")).toBe(false);
  });

  it("uses the cloud theme in GRIT ocean → ice", () => {
    expect(FUNDISA_ORB_THEME).toMatchObject({
      name: "cloud",
      preset: "calm",
      appearance: { upperColor: "#4c7b9a", highlightColor: "#dfe9ef" },
    });
  });
});

// Autoplay once per browser tab (2026-12-15): a reload must not restart her.
describe("autoplayedKey", () => {
  it("names each narration and each file recording separately", () => {
    const a = autoplayedKey({ kind: "narration", narrationId: "n1" });
    expect(a).toBe(autoplayedKey({ kind: "narration", narrationId: "n1" }));
    expect(a).not.toBe(autoplayedKey({ kind: "narration", narrationId: "n2" }));
    expect(
      autoplayedKey({ kind: "file", src: "/learn/courses/c/welcome?v=1" }),
    ).not.toBe(autoplayedKey({ kind: "file", src: "/learn/courses/c/welcome?v=2" }));
  });

  it("never confuses a file with a narration of the same text", () => {
    expect(autoplayedKey({ kind: "file", src: "n1" })).not.toBe(
      autoplayedKey({ kind: "narration", narrationId: "n1" }),
    );
  });
});
