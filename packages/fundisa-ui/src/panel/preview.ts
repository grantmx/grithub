import type { EditorFiles } from "./files";

/**
 * The live preview document (design.md §14, 2026-12-11). The learner's files
 * run in a sandboxed frame (`sandbox="allow-scripts"`: an opaque origin, no
 * access to the LMS's cookies, storage or page). A small bridge forwards
 * console output and uncaught errors to the panel with postMessage, tagged
 * with a per-run token so other frames can't write into the console.
 */

export type ConsoleLevel = "log" | "warn" | "error";
export type ConsoleEntry = { level: ConsoleLevel; message: string; timestamp: Date };

export const PREVIEW_SOURCE = "fundisa-preview";
const MAX_MESSAGE = 2000;

/** `</script` and `</style` inside learner code would end our own tags early. */
function escapeClosing(code: string, tag: "script" | "style"): string {
  return code.replace(new RegExp(`</(${tag})`, "gi"), "<\\/$1");
}

function bridge(token: string): string {
  // Runs inside the frame. Kept small and dependency-free.
  return `(() => {
  const token = ${JSON.stringify(token)};
  const show = (v) => {
    if (typeof v === "string") return v;
    if (v instanceof Error) return v.name + ": " + v.message;
    try { return JSON.stringify(v); } catch { return String(v); }
  };
  const send = (level, args) => {
    try {
      parent.postMessage({ source: ${JSON.stringify(PREVIEW_SOURCE)}, token, level,
        message: Array.from(args, show).join(" ") }, "*");
    } catch {}
  };
  for (const level of ["log", "warn", "error"]) {
    const original = console[level].bind(console);
    console[level] = (...args) => { send(level, args); original(...args); };
  }
  console.info = console.log;
  addEventListener("error", (e) => send("error", [e.message + (e.lineno ? " (line " + e.lineno + ")" : "")]));
  addEventListener("unhandledrejection", (e) => send("error", ["Unhandled promise: " + show(e.reason)]));
})();`;
}

/**
 * The learner's index.html is used as the body; style.css and script.js are
 * added around it (script last, so the page exists when it runs).
 */
export function buildPreviewDoc(files: EditorFiles, token: string): string {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<script>${bridge(token)}</script>`,
    `<style>${escapeClosing(files["style.css"], "style")}</style>`,
    "</head>",
    "<body>",
    files["index.html"],
    `<script>${escapeClosing(files["script.js"], "script")}</script>`,
    "</body>",
    "</html>",
  ].join("\n");
}

/** A console entry from a preview message, or null if it isn't one of ours. */
export function readConsoleMessage(
  data: unknown,
  token: string,
  now: Date = new Date(),
): ConsoleEntry | null {
  if (typeof data !== "object" || data === null) return null;
  const d = data as Record<string, unknown>;
  if (d.source !== PREVIEW_SOURCE || d.token !== token) return null;
  const level = d.level;
  if (level !== "log" && level !== "warn" && level !== "error") return null;
  if (typeof d.message !== "string") return null;
  const message =
    d.message.length > MAX_MESSAGE ? `${d.message.slice(0, MAX_MESSAGE)}…` : d.message;
  return { level, message, timestamp: now };
}
