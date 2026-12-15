"use client";

import { useState } from "react";
import ui from "@/components/ui.module.css";
import { LibraryCategoriesPanel } from "./LibraryCategoriesPanel";

type Category = { id: string; name: string; resources: number };

/** "Categories" at the top right of the library manager (design.md §14, 2026-12-15). */
export function LibraryCategoriesDialog({
  categories,
}: {
  categories: Category[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={ui.secondary}
        onClick={() => setOpen(true)}
      >
        Categories
      </button>
      {open ? (
        <LibraryCategoriesPanel
          categories={categories}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
