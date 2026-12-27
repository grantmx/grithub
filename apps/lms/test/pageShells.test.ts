import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");

const files = (dir: string): string[] =>
  readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : [p];
  });

describe("public course and library pages (design.md §14, 2026-12-04)", () => {
  it("each have their own loading skeleton", () => {
    const missing = files("app/(public)")
      .filter((f) => f.endsWith("page.tsx"))
      .filter((f) => !existsSync(path.join(root, path.dirname(f), "loading.tsx")));
    expect(missing).toEqual([]);
  });
});

describe("images", () => {
  it("use next/image, never a bare <img>", () => {
    const bare = [...files("app"), ...files("components"), "lib/markdown.tsx"]
      .filter((f) => f.endsWith(".tsx"))
      .filter((f) => /<img[\s/>]/.test(readFileSync(path.join(root, f), "utf8")));
    expect(bare).toEqual([]);
  });
});
