import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  MultiSelectChips,
  nextActive,
  toggleValue,
} from "@/components/MultiSelectChips";

const options = [
  { value: "t1", label: "Digital skills" },
  { value: "t2", label: "Business" },
  { value: "t3", label: "Agriculture" },
];

describe("MultiSelectChips (design.md §14, 2026-12-06 'Several topics')", () => {
  it("adds and removes values, keeping the options' order", () => {
    expect(toggleValue(options, [], "t3")).toEqual(["t3"]);
    expect(toggleValue(options, ["t3"], "t1")).toEqual(["t1", "t3"]);
    expect(toggleValue(options, ["t1", "t3"], "t1")).toEqual(["t3"]);
  });

  it("moves the highlight with the arrow keys, Home and End, staying in range", () => {
    expect(nextActive("ArrowDown", 0, 3)).toBe(1);
    expect(nextActive("ArrowDown", 2, 3)).toBe(2);
    expect(nextActive("ArrowUp", 0, 3)).toBe(0);
    expect(nextActive("Home", 2, 3)).toBe(0);
    expect(nextActive("End", 0, 3)).toBe(2);
    expect(nextActive("a", 1, 3)).toBeNull();
    expect(nextActive("ArrowDown", 0, 0)).toBeNull();
  });

  it("renders a chip with a Remove button and a hidden input per picked value, list closed", () => {
    const html = renderToStaticMarkup(
      <MultiSelectChips
        id="topics-x"
        name="topicId"
        label="Topics"
        options={options}
        defaultValue={["t2", "t1", "gone"]}
        emptyText="Other courses (no topic)"
      />,
    );
    // Options' order, unknown ids dropped.
    const inputs = [...html.matchAll(/<input type="hidden" name="topicId" value="([^"]+)"/g)].map((m) => m[1]);
    expect(inputs).toEqual(["t1", "t2"]);
    expect(html).toContain('aria-label="Remove Digital skills"');
    expect(html).toContain('aria-label="Remove Business"');
    expect(html).not.toContain("Remove Agriculture");
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-multiselectable="true"');
    expect(html).toMatch(/role="listbox"[^>]*hidden=""/);
    expect(html).toMatch(/aria-selected="true"[^>]*>.*Digital skills/);
    expect(html).not.toContain("Other courses (no topic)");
  });

  it("shows the empty text and submits nothing when nothing is picked", () => {
    const html = renderToStaticMarkup(
      <MultiSelectChips
        id="topics-y"
        name="topicId"
        label="Topics"
        options={options}
        emptyText="Other courses (no topic)"
      />,
    );
    expect(html).toContain("Other courses (no topic)");
    expect(html).not.toContain('type="hidden"');
  });
});
