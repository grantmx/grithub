import { describe, expect, it } from "vitest";
import {
  FUNDISA_INTRO,
  FUNDISA_ORB_THEME,
  isSameOrigin,
  levelFromSamples,
  orbSignal,
  simulatedLevel,
  skipBack,
  spokenDuration,
} from "@/lib/fundisa";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";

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
    expect(isSameOrigin(FUNDISA_INTRO.src)).toBe(true);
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

  it("ships the intro as a small 64 kbps file in public/", () => {
    const file = join(__dirname, "..", "public", FUNDISA_INTRO.src);
    expect(existsSync(file)).toBe(true);
    const bytes = statSync(file).size;
    // 92 s at 64 kbps ≈ 736 KB; 128 kbps would be about twice that.
    expect(bytes).toBeLessThan(900_000);
    expect(
      Math.abs((bytes * 8) / 64_000 - FUNDISA_INTRO.durationSeconds),
    ).toBeLessThan(3);
  });
});
