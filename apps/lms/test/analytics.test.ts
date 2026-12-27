import { describe, expect, it } from "vitest";
import { cleanLocation, cleanReferrer, isMeasuredPath } from "@/lib/analyticsPaths";

const ORIGIN = "https://learn.example.org";

describe("measured pages", () => {
  it("covers the buying journey", () => {
    for (const path of [
      "/learn/courses",
      "/learn/courses/abc",
      "/learn/courses/bundles/abc",
      "/signup",
      "/signup/check-email",
      "/setup",
      "/checkout/course/abc",
      "/orders/abc",
      "/orders/abc/pay",
    ]) {
      expect(isMeasuredPath(path), path).toBe(true);
    }
  });

  it("leaves out learning, staff, admin and token links", () => {
    for (const path of [
      "/",
      "/learn",
      "/learn/attempt/abc",
      "/learn/section/abc",
      "/staff",
      "/admin/orders/abc",
      "/profile",
      "/signin",
      "/setup/secret-token",
      "/auth/link/secret-token",
      "/claim/secret-code",
      "/verify/123",
      "/certificates/123",
    ]) {
      expect(isMeasuredPath(path), path).toBe(false);
    }
  });
});

describe("what Google is told", () => {
  it("drops order ids, private query strings and fragments, keeping campaign tags", () => {
    expect(cleanLocation(`${ORIGIN}/orders/0b7c-uuid?email=a%40b.c&utm_source=news#x`)).toBe(
      `${ORIGIN}/orders/order?utm_source=news`,
    );
    expect(cleanLocation(`${ORIGIN}/setup?next=%2Fclaim%2Fsecret`)).toBe(`${ORIGIN}/setup`);
  });

  it("never passes on a token page's address as the referrer", () => {
    expect(cleanReferrer(`${ORIGIN}/setup/secret-token`, ORIGIN)).toBe(`${ORIGIN}/`);
    expect(cleanReferrer("https://www.payfast.co.za/eng/process?x=1", ORIGIN)).toBe("https://www.payfast.co.za/");
    expect(cleanReferrer(`${ORIGIN}/learn/courses/abc`, ORIGIN)).toBe(`${ORIGIN}/learn/courses/abc`);
    expect(cleanReferrer("", ORIGIN)).toBe("");
  });
});
