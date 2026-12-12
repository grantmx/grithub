/**
 * The learner's three files in Fundisa's editor (design.md §14, 2026-12-11):
 * index.html, style.css, script.js. Kept in the browser per lesson for now
 * (localStorage); saving to the learner's account comes with the chat route.
 */

export type FileName = "index.html" | "style.css" | "script.js";
export type EditorFiles = Record<FileName, string>;

export const FILE_NAMES: readonly FileName[] = ["index.html", "style.css", "script.js"];

export const STARTER_FILES: EditorFiles = {
  "index.html": "<h1>Hello</h1>\n<p>Start building here.</p>\n",
  "style.css": "body {\n  font-family: system-ui, sans-serif;\n}\n",
  "script.js": 'console.log("Hello from script.js");\n',
};

/** Longest file kept, so one runaway paste can't fill the browser's storage. */
export const MAX_FILE_CHARS = 100_000;

const VERSION = 1;

export function storageKey(scope: string): string {
  return `fundisa:editor:v${VERSION}:${scope}`;
}

/** Saved files, or the starter files when nothing (valid) is saved. */
export function parseSavedFiles(raw: string | null): EditorFiles {
  if (!raw) return { ...STARTER_FILES };
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null) return { ...STARTER_FILES };
    const out = { ...STARTER_FILES };
    for (const name of FILE_NAMES) {
      const v = (data as Record<string, unknown>)[name];
      if (typeof v === "string") out[name] = v.slice(0, MAX_FILE_CHARS);
    }
    return out;
  } catch {
    return { ...STARTER_FILES };
  }
}

export function serialiseFiles(files: EditorFiles): string {
  const out: Partial<EditorFiles> = {};
  for (const name of FILE_NAMES) out[name] = files[name].slice(0, MAX_FILE_CHARS);
  return JSON.stringify(out);
}
