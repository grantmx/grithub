"use client";

import { useState } from "react";
import ui from "@/components/ui.module.css";
import { TopicsPanel } from "./TopicsPanel";

type Topic = { id: string; name: string; courses: number };

/**
 * "Topics" at the top right of Admin → Courses (design.md §14, 2026-12-06):
 * the Learn page's topics (add, rename, reorder, delete) in a dialog.
 */
export function TopicsDialog({ topics }: { topics: Topic[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={ui.secondary}
        onClick={() => setOpen(true)}
      >
        Topics
      </button>
      {open ? (
        <TopicsPanel topics={topics} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
