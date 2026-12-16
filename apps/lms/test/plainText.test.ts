import { describe, expect, it } from "vitest";
import { plainText } from "@/lib/markdownParse";

describe("plainText (summaries shown as plain text, 2026-12-16)", () => {
  it.each([
    ["Plain words stay.", "Plain words stay."],
    ["**Bold** and __strong__ text", "Bold and strong text"],
    ["*Italic* and _em_ text", "Italic and em text"],
    ["## Welcome\nLearn the basics.", "Welcome Learn the basics."],
    ["- one\n- two\n1. three", "one two three"],
    ["> [!NOTE]\n> Read this first", "Read this first"],
    ["See [our site](https://example.test) now", "See our site now"],
    ["![A cover](cover.png) Intro", "Intro"],
    ["Use `code` and ~~old~~ words", "Use code and old words"],
    ["snake_case_name and 2 * 3 = 6", "snake_case_name and 2 * 3 = 6"],
  ])("%j → %j", (md, want) => {
    expect(plainText(md)).toBe(want);
  });
});
