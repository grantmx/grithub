import { zipSync } from "fflate";

/**
 * Turning what a person picked or dropped on Import a course into the one zip
 * the server reads (design.md §14, 2026-12-22). Runs in the browser; nothing
 * here touches the network.
 */

export type Picked = { name: string; files: number; zip: Blob };
export type PickedFile = { path: string; file: Blob };

/** Zip files from a folder; hidden files (.DS_Store, .git) are left out. */
export async function zipPicked(items: PickedFile[]): Promise<Picked | null> {
  const entries: Record<string, Uint8Array> = {};
  let top = "";
  for (const { path, file } of items) {
    if (path.split("/").some((p) => p.startsWith("."))) continue;
    top ||= path.split("/")[0] ?? "";
    entries[path] = new Uint8Array(await file.arrayBuffer());
  }
  const count = Object.keys(entries).length;
  if (count === 0) return null;
  return {
    name: top || "Folder",
    files: count,
    zip: new Blob([zipSync(entries, { level: 6 })], { type: "application/zip" }),
  };
}

/** The slice of the browser's FileSystemEntry API used here (not in every TS lib). */
export type DroppedEntry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (ok: (f: File) => void, fail: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (ok: (list: DroppedEntry[]) => void, fail: (e: unknown) => void) => void;
  };
};

async function walk(entry: DroppedEntry, out: PickedFile[]): Promise<void> {
  const path = entry.fullPath.replace(/^\//, "");
  if (path.split("/").some((p) => p.startsWith("."))) return;
  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((ok, fail) => entry.file!(ok, fail));
    out.push({ path, file });
  } else if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    // readEntries returns at most ~100 at a time; read until it comes back empty.
    for (;;) {
      const batch = await new Promise<DroppedEntry[]>((ok, fail) => reader.readEntries(ok, fail));
      if (batch.length === 0) break;
      for (const child of batch) await walk(child, out);
    }
  }
}

/** Every file under the dropped folder(s), with paths that start at the folder's own name. */
export async function filesFromEntries(entries: DroppedEntry[]): Promise<PickedFile[]> {
  const out: PickedFile[] = [];
  for (const e of entries) await walk(e, out);
  return out;
}

export const isZipName = (name: string): boolean => name.toLowerCase().endsWith(".zip");
