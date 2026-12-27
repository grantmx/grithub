import { describe, expect, it } from "vitest";
import { config } from "@/proxy";

const runsProxy = (path: string) =>
  config.matcher.some((m) => new RegExp(`^${m}$`).test(path));

describe("proxy matcher", () => {
  it("leaves public static files alone, so signed-out pages can show them", () => {
    expect(runsProxy("/assets/11667285_20943517.svg")).toBe(false);
    expect(runsProxy("/brand/logo.svg")).toBe(false);
  });

  it("still guards pages and the signed-in audio clip", () => {
    expect(runsProxy("/learn")).toBe(true);
    expect(runsProxy("/audio/fundisa-intro.mp3")).toBe(true);
  });
});
