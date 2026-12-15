import { describe, expect, it } from "vitest";
import {
  decodePreviewCheck,
  encodePreviewCheck,
  previewCheckCookie,
} from "@/lib/previewCheckState";

// Course preview keeps its check card in a cookie, not the URL, so answering
// never reloads the page or stops Fundisa (2026-12-15).
describe("preview check state", () => {
  it("round-trips the card's fields", () => {
    const s = { q: "2", t: "1", n: "abcDEF12_-", a: "tok.en~1" };
    expect(decodePreviewCheck(encodePreviewCheck(s))).toEqual(s);
  });

  it("drops empty and unknown fields", () => {
    expect(encodePreviewCheck({ q: "3", a: "" })).toBe("q=3");
    expect(decodePreviewCheck("q=1&x=evil")).toEqual({ q: "1" });
  });

  it("treats a missing or junk cookie as a fresh card", () => {
    expect(decodePreviewCheck(undefined)).toEqual({});
    expect(decodePreviewCheck("")).toEqual({});
    expect(decodePreviewCheck("%%%")).toEqual({});
  });

  it("caps long values", () => {
    expect(decodePreviewCheck(`a=${"x".repeat(500)}`).a).toHaveLength(200);
  });

  it("keeps one card per lesson", () => {
    expect(previewCheckCookie("s1")).not.toBe(previewCheckCookie("s2"));
  });
});
