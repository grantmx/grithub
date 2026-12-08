import { describe, expect, it } from "vitest";
import { returnUrl, withParam } from "@/lib/returnUrl";

describe("withParam", () => {
  it("adds a query value before the hash", () => {
    expect(withParam("/a#x", "done", "ok")).toBe("/a?done=ok#x");
    expect(withParam("/a?as=moderator", "done", "a b")).toBe("/a?as=moderator&done=a%20b");
  });
});

describe("returnUrl", () => {
  const page = "/staff/content-review/section/s1";

  it("puts the anchor in the query so the URL is never a hash-only change", () => {
    const a = returnUrl(`${page}#item-a`, "done", "approved");
    const b = returnUrl(`${page}#item-b`, "done", "approved");
    expect(a).toBe(`${page}?done=approved&at=item-a#item-a`);
    expect(a.split("#")[0]).not.toBe(b.split("#")[0]);
  });

  it("keeps ?as=moderator and leaves anchor-less URLs alone", () => {
    expect(returnUrl(`${page}?as=moderator#item-a`, "error", "No")).toBe(
      `${page}?as=moderator&error=No&at=item-a#item-a`,
    );
    expect(returnUrl(page, "done", "approved_all:3")).toBe(`${page}?done=approved_all%3A3`);
  });
});
