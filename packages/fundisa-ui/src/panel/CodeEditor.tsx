"use client";

import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { useEffect, useRef } from "react";
import type { FileName } from "./files";

const LANGUAGE: Record<FileName, () => Extension> = {
  "index.html": () => html(),
  "style.css": () => css(),
  "script.js": () => javascript(),
};

/** Colours from the LMS tokens (via .fundisa-root), so light/dark follow the Display menu. */
const theme = EditorView.theme({
  "&": {
    height: "100%",
    fontSize: "1.4rem",
    color: "var(--foreground)",
    backgroundColor: "var(--background)",
  },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.6" },
  ".cm-gutters": {
    backgroundColor: "var(--muted)",
    color: "var(--muted-foreground)",
    border: "none",
  },
  ".cm-activeLine, .cm-activeLineGutter": {
    backgroundColor: "color-mix(in srgb, var(--muted) 60%, transparent)",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-cursor": { borderLeftColor: "var(--foreground)" },
});

/**
 * One CodeMirror 6 editor for the open file (design.md §14, 2026-12-11).
 * Remounts the state when the file changes, keeps one view.
 */
export function CodeEditor({
  file,
  value,
  onChange,
}: {
  file: FileName;
  value: string;
  onChange: (value: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const latest = useRef(onChange);
  latest.current = onChange;

  useEffect(() => {
    if (!host.current) return;
    const v = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          LANGUAGE[file](),
          theme,
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ "aria-label": `Code editor: ${file}` }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) latest.current(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
    // A new state per file; typing doesn't recreate it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  return <div ref={host} className="h-full min-h-0 overflow-hidden" />;
}
