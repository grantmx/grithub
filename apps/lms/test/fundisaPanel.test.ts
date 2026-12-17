import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_FILE_CHARS,
  PREVIEW_SOURCE,
  STARTER_FILES,
  buildPreviewDoc,
  parseSavedFiles,
  placeholderReply,
  readConsoleMessage,
  serialiseFiles,
  storageKey,
  transcriptMessage,
} from "fundisa-ui";

// Fundisa's panel (design.md §14, 2026-12-11): reply format, the editor's
// files, the sandboxed preview, and the isolation of its Tailwind styles.
// No database. All content is made up.

describe("replies", () => {
  it("shows the transcript as Fundisa's first message", () => {
    expect(transcriptMessage("  Hello, I'm Fundisa.  ")).toEqual({
      id: "transcript",
      from: "fundisa",
      kind: "transcript",
      reply: { explanation: "Hello, I'm Fundisa.", code_blocks: [] },
    });
  });

  it("uses the gated reply format for placeholders, with no code and a short echo", () => {
    const r = placeholderReply(`  how do I   add a label?  ${"x".repeat(200)}`);
    expect(r.code_blocks).toEqual([]);
    expect(r.review_request).toBeUndefined();
    expect(r.explanation).toContain("how do I add a label?");
    expect(r.explanation).toContain("…");
    expect(r.explanation.length).toBeLessThan(400);
  });

  it("only mentions the editor where there is one (design.md §14, 2026-12-17)", () => {
    expect(placeholderReply("What is a prompt?").explanation).toContain("editor");
    const chatOnly = placeholderReply("What is a prompt?", { editor: false });
    expect(chatOnly.explanation).not.toContain("editor");
    expect(chatOnly.explanation).toContain("What is a prompt?");
    expect(chatOnly.code_blocks).toEqual([]);
  });
});

describe("editor files", () => {
  it("starts from the starter files when nothing valid is saved", () => {
    for (const raw of [null, "", "not json", "42", "null", "[]"]) {
      expect(parseSavedFiles(raw)).toEqual(STARTER_FILES);
    }
  });

  it("keeps saved files, ignores unknown or non-text entries and caps size", () => {
    const saved = JSON.stringify({
      "index.html": "<p>Mine</p>",
      "script.js": 42,
      "evil.js": "alert(1)",
      "style.css": "a".repeat(MAX_FILE_CHARS + 10),
    });
    const files = parseSavedFiles(saved);
    expect(files["index.html"]).toBe("<p>Mine</p>");
    expect(files["script.js"]).toBe(STARTER_FILES["script.js"]);
    expect(files["style.css"]).toHaveLength(MAX_FILE_CHARS);
    expect(Object.keys(files).sort()).toEqual(["index.html", "script.js", "style.css"]);
    expect(parseSavedFiles(serialiseFiles(files))).toEqual(files);
  });

  it("keeps files per lesson, under a versioned key", () => {
    expect(storageKey("sec-1")).toBe("fundisa:editor:v1:sec-1");
    expect(storageKey("sec-1")).not.toBe(storageKey("sec-2"));
  });
});

describe("preview", () => {
  const files = {
    "index.html": "<h1>Hi</h1>",
    "style.css": "h1 { color: red } </STYLE><b>out</b>",
    "script.js": 'console.log("</script><img src=x>")',
  };

  it("puts the learner's page in the body, CSS in the head and the script last", () => {
    const doc = buildPreviewDoc(files, "tok");
    expect(doc.indexOf("<h1>Hi</h1>")).toBeGreaterThan(doc.indexOf("<body>"));
    expect(doc.indexOf("h1 { color: red }")).toBeLessThan(doc.indexOf("</head>"));
    expect(doc.lastIndexOf('console.log("')).toBeGreaterThan(doc.indexOf("<h1>Hi</h1>"));
    expect(doc).toContain(JSON.stringify("tok"));
  });

  it("can't be broken out of by closing tags inside the learner's CSS or JS", () => {
    const doc = buildPreviewDoc(files, "tok");
    expect(doc.match(/<\/style>/g)).toHaveLength(1);
    expect(doc.match(/<\/script>/g)).toHaveLength(2); // the bridge and the learner's script
  });

  it("accepts console messages only from this run's frame", () => {
    const now = new Date("2026-12-11T10:00:00Z");
    const ok = { source: PREVIEW_SOURCE, token: "tok", level: "warn", message: "careful" };
    expect(readConsoleMessage(ok, "tok", now)).toEqual({ level: "warn", message: "careful", timestamp: now });
    expect(readConsoleMessage({ ...ok, token: "other" }, "tok")).toBeNull();
    expect(readConsoleMessage({ ...ok, source: "someone-else" }, "tok")).toBeNull();
    expect(readConsoleMessage({ ...ok, level: "debug" }, "tok")).toBeNull();
    expect(readConsoleMessage({ ...ok, message: 5 }, "tok")).toBeNull();
    expect(readConsoleMessage("careful", "tok")).toBeNull();
    expect(readConsoleMessage({ ...ok, message: "x".repeat(5000) }, "tok")?.message).toHaveLength(2001);
  });
});

describe("panel styles (Tailwind for the panel only)", () => {
  const pkg = path.resolve(__dirname, "../../../packages/fundisa-ui");
  const built = readFileSync(path.join(pkg, "dist/fundisa.css"), "utf8");

  /** Every selector in the file, split at top-level commas. */
  function selectors(css: string): string[] {
    // Tailwind's --tw-* defaults: custom properties only, harmless everywhere.
    const body = css.replace(/@layer properties\{@supports[^{]*\{[^{}]*\{[^}]*\}\}\}/, "");
    const out: string[] = [];
    for (const m of body.matchAll(/([^{};]+)\{/g)) {
      const sel = m[1]!.trim();
      if (!sel || sel.startsWith("@") || /^(from|to|\d+%)$/.test(sel)) continue;
      let depth = 0;
      let part = "";
      let escaped = false;
      for (const ch of sel) {
        if (escaped) {
          part += ch;
          escaped = false;
          continue;
        }
        if (ch === "\\") escaped = true;
        if (ch === "(") depth += 1;
        if (ch === ")") depth -= 1;
        if (ch === "," && depth === 0) {
          out.push(part.trim());
          part = "";
        } else part += ch;
      }
      out.push(part.trim());
    }
    return out;
  }

  it("never changes LMS pages: no :root variables, and every rule needs one of the panel's classes", () => {
    expect(built).not.toMatch(/:root|:host/);
    const sels = selectors(built);
    expect(sels.length).toBeGreaterThan(50);
    // The LMS uses CSS Modules plus one global class (skip-link), so a rule
    // that needs a class can only match inside the panel.
    expect(sels.filter((s) => !s.includes("."))).toEqual([]);
    expect(sels.filter((s) => s.includes("skip-link"))).toEqual([]);
    expect(sels).toContain(".fundisa-root");
  });

  it("is up to date with src/styles.css (run `yarn workspace fundisa-ui build:css`)", () => {
    const cli = path.join(pkg, "node_modules/.bin/tailwindcss");
    const bin = [cli, path.resolve(pkg, "../../node_modules/.bin/tailwindcss")].find((p) => {
      try {
        readFileSync(p);
        return true;
      } catch {
        return false;
      }
    });
    expect(bin, "tailwindcss CLI not installed").toBeTruthy();
    const fresh = execFileSync(bin!, ["-i", "src/styles.css", "--minify"], {
      cwd: pkg,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    expect(fresh.trim()).toBe(built.trim());
  });
});
