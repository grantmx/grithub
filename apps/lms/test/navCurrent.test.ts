import { describe, expect, it } from "vitest";
import { LEARNER_GROUPS } from "@/components/AppShell";
import { isNavCurrent, navExcludes } from "@/lib/navCurrent";

const items = LEARNER_GROUPS.flatMap((g) => g.items);
const paths = items.map((i) => i.match ?? i.href);
const current = (pathname: string) =>
  items
    .filter((i) => {
      const p = i.match ?? i.href;
      return isNavCurrent(pathname, p, p === "/", navExcludes(p, paths));
    })
    .map((i) => i.href);

describe("sidebar current link", () => {
  it.each([
    ["/", ["/"]],
    ["/learn/q1", ["/learn"]],
    ["/messages", ["/messages"]],
    ["/messages/c/abc", ["/messages"]],
    ["/messages/help/new", ["/messages/help/new"]],
    ["/messages/help/t1", ["/messages/help/new"]],
    ["/library", ["/library"]],
  ])("%s highlights %j", (pathname, want) => {
    expect(current(pathname)).toEqual(want);
  });

  it("ignores query strings", () => {
    expect(isNavCurrent("/a/b", "/a?x=1", false, ["/a/b?y=2"])).toBe(false);
    expect(isNavCurrent("/a", "/a?x=1")).toBe(true);
  });

  it("never excludes from the home link", () => {
    expect(navExcludes("/", ["/", "/learn"])).toEqual([]);
  });
});
