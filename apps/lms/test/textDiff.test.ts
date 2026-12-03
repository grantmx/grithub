import { describe, expect, it } from "vitest";
import { diffText, hasChanges } from "@/lib/textDiff";

const render = (before: string, after: string) =>
  diffText(before, after)
    .map((p) => (p.op === "same" ? p.text : p.op === "add" ? `{+${p.text}+}` : `[-${p.text}-]`))
    .join("");

describe("diffText (moderator change view)", () => {
  it("returns no changes for identical text", () => {
    expect(hasChanges(diffText("same text", "same text"))).toBe(false);
    expect(diffText("", "")).toEqual([]);
  });

  it("marks a replaced word", () => {
    expect(render("Use let for a variable", "Use const for a variable")).toBe("Use [-let-]{+const+} for a variable");
  });

  it("marks added and removed words and keeps the rest", () => {
    expect(render("one two three", "one three four")).toBe("one [-two -]three{+ four+}");
  });

  it("handles empty before or after", () => {
    expect(render("", "new text")).toBe("{+new text+}");
    expect(render("old text", "")).toBe("[-old text-]");
  });

  it("rebuilds both versions exactly from the parts", () => {
    const before = "## Heading\n\nSome text with `code`.\n\n- a\n- b\n";
    const after = "## Heading\n\nSome changed text with `code`.\n\n- a\n- c\n- d\n";
    const parts = diffText(before, after);
    expect(parts.filter((p) => p.op !== "add").map((p) => p.text).join("")).toBe(before);
    expect(parts.filter((p) => p.op !== "del").map((p) => p.text).join("")).toBe(after);
  });

  it("falls back to a line diff for very long texts and still rebuilds both", () => {
    const before = Array.from({ length: 3000 }, (_, i) => `word${i}`).join(" ") + "\nlast line\n";
    const after = before.replace("last line", "final line");
    const parts = diffText(before, after);
    expect(parts.filter((p) => p.op !== "add").map((p) => p.text).join("")).toBe(before);
    expect(parts.filter((p) => p.op !== "del").map((p) => p.text).join("")).toBe(after);
    expect(parts.some((p) => p.op === "del" && p.text.includes("last line"))).toBe(true);
  });
});
