import { describe, expect, it } from "vitest";
import { isCourseView } from "@/lib/navCookie";

describe("isCourseView (sidebar auto-collapse, 2026-12-08)", () => {
  it.each([
    ["/learn/q1", true],
    ["/learn/section/s1", true],
    ["/learn/discuss/m1", true],
    ["/learn/attempt/a1", true],
    ["/preview/q1", true],
    ["/preview/section/s1", true],
    ["/learn/courses", false],
    ["/learn/courses/bundles", false],
    ["/learn/courses/q1", false],
    ["/learn/courses/bundles/b1", false],
    ["/learn", false],
    ["/learn/", false],
    ["/", false],
    ["/library", false],
    ["/staff/learners", false],
    ["/learning", false],
  ])("%s → %s", (path, expected) => {
    expect(isCourseView(path)).toBe(expected);
  });
});
