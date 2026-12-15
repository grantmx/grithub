import type { Metadata } from "next";
import ui from "@/components/ui.module.css";
import { LibraryManager } from "@/components/library/LibraryManager";
import { staffLibrary } from "@/lib/server/library";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Library" };

/**
 * Staff → Library (design.md §14, 2026-12-15): the library manager, the same
 * page at /admin/library (admins) and /staff/library (facilitators).
 */
export default async function LibraryManagerPage() {
  const { ctx, actor } = await requirePage("/staff/library");
  const data = await staffLibrary(ctx, actor);
  return (
    <div className={ui.stack}>
      <LibraryManager data={data} />
    </div>
  );
}
