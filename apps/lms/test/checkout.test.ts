import { describe, expect, it } from "vitest";
import { MAX_PLACES, checkPeople, checkoutPath, planLines, placesParam } from "@/lib/checkout";

/** Buying for others (phase 3): the pure rules behind the Who page. Made-up people only. */

const ME = "me@example.invalid";

describe("placesParam", () => {
  it("is 1 to 20, default 1", () => {
    expect(placesParam(undefined)).toBe(1);
    expect(placesParam("3")).toBe(3);
    expect(placesParam("0")).toBe(1);
    expect(placesParam("21")).toBe(MAX_PLACES);
    expect(placesParam("2; drop")).toBe(1);
    expect(placesParam(["2", "3"])).toBe(1);
  });
});

describe("checkPeople", () => {
  it("spots the buyer's own row by email (any case) and tidies the rest", () => {
    expect(
      checkPeople(
        [
          { name: "Me", email: " ME@example.invalid " },
          { name: "  Fake   Person ", email: "Fake.Person@Example.invalid" },
        ],
        ME,
      ),
    ).toEqual({ ok: true, buyer: true, others: [{ name: "Fake Person", email: "fake.person@example.invalid" }] });
    expect(checkPeople([{ name: "Other", email: "o@example.invalid" }], ME)).toMatchObject({ ok: true, buyer: false });
  });

  it("needs a name and a different, valid email on every row", () => {
    const r = checkPeople(
      [
        { name: "", email: "a@example.invalid" },
        { name: "B", email: "not-an-email" },
        { name: "C", email: "c@example.invalid" },
        { name: "D", email: "C@example.invalid" },
      ],
      ME,
    );
    expect(r).toEqual({
      ok: false,
      message: "Check the 3 highlighted rows.",
      rowErrors: {
        0: "Enter their name.",
        1: "Enter an email address like name@example.com.",
        3: "This email is already in the list: each person needs their own.",
      },
    });
  });

  it("allows 1 to 20 people", () => {
    const people = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, email: `p${i}@example.invalid` }));
    expect(checkPeople(people(20), ME).ok).toBe(true);
    expect(checkPeople(people(21), ME)).toMatchObject({ ok: false, message: "Choose between 1 and 20 places." });
    expect(checkPeople([], ME).ok).toBe(false);
  });
});

describe("planLines", () => {
  const courses = [
    { id: "a", title: "A", unitCents: 45000 },
    { id: "b", title: "B", unitCents: 0 },
    { id: "c", title: "C", unitCents: 90000 },
  ];

  it("the buyer pays only for what they don't have; everyone else gets every course", () => {
    const { lines, totalCents } = planLines(courses, { buyer: true, othersCount: 2, buyerOwns: new Set(["a"]) });
    expect(lines.map((l) => [l.id, l.quantity, l.buyerIncluded])).toEqual([
      ["a", 2, false],
      ["b", 3, true],
      ["c", 3, true],
    ]);
    expect(totalCents).toBe(2 * 45000 + 3 * 90000);
  });

  it("leaves out lines nobody needs", () => {
    expect(planLines(courses, { buyer: true, othersCount: 0, buyerOwns: new Set(["a", "b"]) }).lines.map((l) => l.id)).toEqual(["c"]);
    expect(planLines(courses, { buyer: false, othersCount: 1, buyerOwns: new Set() }).lines.every((l) => !l.buyerIncluded)).toBe(true);
  });
});

it("checkoutPath", () => {
  expect(checkoutPath("course", "x")).toBe("/checkout/course/x");
  expect(checkoutPath("bundle", "y", 3)).toBe("/checkout/bundle/y?places=3");
});
