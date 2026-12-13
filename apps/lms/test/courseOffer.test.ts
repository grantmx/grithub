import { describe, expect, it } from "vitest";
import { courseOffer, formatPrice, isFree, priceLabel } from "@/lib/courseOffer";

// Card and course-page actions by kind and price (design.md §14, 2026-12-06).

describe("courseOffer", () => {
  it("lets learners enrol only in free short courses", () => {
    expect(courseOffer({ kind: "short_course", priceCents: null })).toBe("enrol");
  });

  it("closes enrolment on paid short courses until payment exists", () => {
    expect(courseOffer({ kind: "short_course", priceCents: 45000 })).toBe("closed");
  });

  it("keeps accredited courses on I'm interested, free or paid", () => {
    expect(courseOffer({ kind: "accredited", priceCents: null })).toBe("interest");
    expect(courseOffer({ kind: "accredited", priceCents: 45000 })).toBe("interest");
  });
});

describe("formatPrice", () => {
  it("labels free courses", () => {
    expect(formatPrice(null)).toBe("Free");
    expect(isFree({ priceCents: null })).toBe(true);
    expect(isFree({ priceCents: 100 })).toBe(false);
  });

  it("shows whole rands without cents", () => {
    expect(formatPrice(45000)).toBe("R450");
  });

  it("groups thousands with a non-breaking space and keeps cents", () => {
    expect(formatPrice(125050)).toBe("R1 250.50");
    expect(formatPrice(100000005)).toBe("R1 000 000.05");
  });
});

describe("priceLabel (design.md §14, 2026-12-13)", () => {
  it("short courses: Free or the amount, never From", () => {
    expect(priceLabel({ kind: "short_course", priceCents: null })).toBe("Free");
    expect(priceLabel({ kind: "short_course", priceCents: 45000, priceNote: "Varies" })).toBe("R450");
  });

  it("accredited: nothing until set, never Free; From when a note says it varies", () => {
    expect(priceLabel({ kind: "accredited", priceCents: null })).toBeNull();
    expect(priceLabel({ kind: "accredited", priceCents: 1_800_000, priceNote: null })).toBe(formatPrice(1_800_000));
    expect(priceLabel({ kind: "accredited", priceCents: 1_800_000, priceNote: "Bursaries available" })).toBe(`From ${formatPrice(1_800_000)}`);
  });
});
