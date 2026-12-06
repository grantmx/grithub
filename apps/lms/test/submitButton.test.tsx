import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SubmitButton } from "@/components/SubmitButton";

describe("SubmitButton", () => {
  it("renders a plain submit button when idle", () => {
    const html = renderToStaticMarkup(<SubmitButton>Save</SubmitButton>);
    expect(html).toContain('type="submit"');
    expect(html).not.toContain("disabled");
    expect(html).not.toContain("aria-busy");
    expect(html).not.toContain("<svg");
    expect(html).toContain("Save");
  });

  it("disables and shows the spinner while busy, keeping its label", () => {
    const html = renderToStaticMarkup(
      <SubmitButton pending>Saving…</SubmitButton>,
    );
    expect(html).toContain("disabled");
    expect(html).toContain('aria-busy="true"');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html.indexOf("<svg")).toBeLessThan(html.indexOf("Saving…"));
  });

  it("keeps its own disabled rule when not busy", () => {
    const html = renderToStaticMarkup(
      <SubmitButton type="button" pending={false} disabled>
        Check file
      </SubmitButton>,
    );
    expect(html).toContain('type="button"');
    expect(html).toContain("disabled");
    expect(html).not.toContain("<svg");
  });
});

describe("form buttons", () => {
  // Every action button shows it is working (design.md §14, 2026-12-06), so
  // new forms must use SubmitButton instead of a bare submit button.
  it("uses SubmitButton for every submit button", () => {
    const root = join(__dirname, "..");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (
          p.endsWith(".tsx") &&
          !p.endsWith("SubmitButton.tsx") &&
          /<button\b[^>]*type="submit"/.test(readFileSync(p, "utf8")))
          offenders.push(relative(root, p));
      }
    };
    walk(join(root, "app"));
    walk(join(root, "components"));
    expect(offenders).toEqual([]);
  });
});
