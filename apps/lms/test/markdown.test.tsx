import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  Markdown,
  parseMarkdown,
  safeUrl,
  validateMarkdown,
} from "@/lib/markdown";

const html = (md: string) => renderToStaticMarkup(<Markdown source={md} />);

describe("Markdown renderer", () => {
  it("renders headings (shifted below the page h1), paragraphs, lists and emphasis", () => {
    const out = html(
      "# Title\n\n## Sub\n\nSome **bold** and *italic* and `code`.\n\n- one\n- two\n\n1. first\n2. second",
    );
    expect(out).toContain('<h2 id="title">Title</h2>');
    expect(out).toContain('<h2 id="sub">Sub</h2>');
    expect(out).toContain("<strong>bold</strong>");
    expect(out).toContain("<em>italic</em>");
    expect(out).toContain("<code>code</code>");
    expect(out).toMatch(/<ul><li>one<\/li><li>two<\/li><\/ul>/);
    expect(out).toMatch(/<ol><li>first<\/li><li>second<\/li><\/ol>/);
    expect(out).not.toContain("<h1");
  });

  it("renders callouts with a visible label and role=note", () => {
    const out = html("> [!TIP]\n> Remember this.");
    expect(out).toContain('role="note"');
    expect(out).toContain(">Tip</p>");
    expect(out).toContain("Remember this.");
  });

  it("renders fenced code blocks verbatim (escaped), focusable for scrolling", () => {
    const out = html("```bash\necho <b>hi</b>\n```");
    expect(out).toContain('tabindex="0"');
    expect(out).toContain("echo &lt;b&gt;hi&lt;/b&gt;");
  });

  it("gives fenced code blocks a copy button (design.md §14, 2026-12-12)", () => {
    const out = html("```bash\necho hi\n```");
    expect(out).toContain('aria-label="bash code"');
    expect(out).toContain('aria-label="Copy code"');
    expect(out).toContain('role="status"');
    // Inline `code` stays plain: no copy button.
    expect(html("Run `ls` now.")).not.toContain("Copy code");
  });

  it("renders GFM tables with a header row, alignment and inline formatting", () => {
    const out = html(
      "Tools:\n\n| Tool or model | Made by |\n|---|:---:|\n| **ChatGPT** | OpenAI |\n| Claude | Anthropic |\n| Short |\n\nAfter.",
    );
    expect(out).toContain('<th scope="col">Tool or model</th>');
    expect(out).toContain('<th scope="col" style="text-align:center">Made by</th>');
    expect(out).toContain("<td><strong>ChatGPT</strong></td>");
    expect(out).toContain('<td style="text-align:center">Anthropic</td>');
    // A short row is padded to the header's width.
    expect(out).toContain('<td>Short</td><td style="text-align:center"></td>');
    expect(out).toContain('role="region"');
    expect(out).toContain("<p>After.</p>");
    expect(out).not.toContain("|---|");
  });

  it("starts a table right after a paragraph line, and keeps escaped bars", () => {
    const blocks = parseMarkdown("Intro line\n| a | b \\| c |\n| - | - |\n| 1 | 2 |");
    expect(blocks[0]).toEqual({ type: "paragraph", text: "Intro line" });
    expect(blocks[1]).toMatchObject({ type: "table", header: ["a", "b | c"], rows: [["1", "2"]] });
  });

  it("leaves a lone | line that isn't a table as text", () => {
    expect(parseMarkdown("a | b\n\n---")).toEqual([
      { type: "paragraph", text: "a | b" },
      { type: "rule" },
    ]);
  });

  it("renders images with alt text, lazily", () => {
    const out = html("![A router joining two networks](/content/demo/x.svg)");
    expect(out).toContain('alt="A router joining two networks"');
    expect(out).toContain('loading="lazy"');
  });

  it("never renders an image without alt text", () => {
    const out = html("![](/content/demo/x.svg)");
    expect(out).not.toContain("<img");
    expect(out).toContain("needs a description");
    expect(validateMarkdown("![](/x.svg)")).toEqual([
      { line: 1, message: "Image is missing alt text (a description)." },
    ]);
  });

  it("never passes raw HTML through", () => {
    const out = html(
      '<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">',
    );
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;script&gt;");
  });

  it("drops unsafe link and image URLs", () => {
    const out = html(
      "[click](javascript:alert(1)) and [ok](https://example.invalid)\n\n![x](javascript:alert(1))",
    );
    expect(out).not.toContain("javascript:");
    expect(out).toContain('href="https://example.invalid"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(safeUrl("//evil.example")).toBeNull();
    expect(safeUrl("data:image/png;base64,AA", { images: true })).toBeNull();
  });

  it("parses the demo seed format", () => {
    const blocks = parseMarkdown("> [!NOTE]\n> Demo.\n\n## Heading\n\nText.");
    expect(blocks.map((b) => b.type)).toEqual([
      "callout",
      "heading",
      "paragraph",
    ]);
  });
});
