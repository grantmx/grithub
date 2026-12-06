import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { unzipSync } from "fflate";
import type { PackageFiles } from "./parse";
import type { Finding } from "./text";

const MAX_FILE_BYTES = 2_000_000;
const TEXT_FILE = /\.(md|csv|ya?ml|txt)$/i;
/** The one binary file a package may carry: a cover image at its root (ADR-023). */
const COVER_ASSET = /^cover\.(webp|jpe?g|png)$/i;
/** Matches COVER_MAX_BYTES in lib/server/courseCover.ts. */
const MAX_COVER_BYTES = 4_000_000;
const isCoverAsset = (rel: string) => COVER_ASSET.test(rel); // root only: no "/"

/** Zip limits for uploads from the LMS (zip-bomb protection). */
export const MAX_ZIP_ENTRIES = 500;
export const MAX_ZIP_TOTAL_BYTES = 15_000_000;

/** `bytes` is null when the file wasn't read (too large or not a text file). */
export type PackageEntry = { path: string; size: number; bytes: Uint8Array | null };
/** `assets`: binary files kept by name (only a root cover image). */
export type PackageRead = { files: PackageFiles; assets: Map<string, Uint8Array>; findings: Finding[] };
type Read = PackageRead;

/**
 * The package rules shared by the folder reader (CLI) and the zip reader (the
 * Import a course page): hidden files (.DS_Store) and non-text files are
 * skipped and reported; text files over 2 MB are errors.
 */
export function packageFromEntries(entries: PackageEntry[]): Read {
  const files: PackageFiles = new Map();
  const assets = new Map<string, Uint8Array>();
  const findings: Finding[] = [];
  const decoder = new TextDecoder("utf-8");
  for (const { path: rel, size, bytes } of [...entries].sort((a, b) =>
    a.path.localeCompare(b.path),
  )) {
    const parts = rel.split("/");
    if (parts.some((p) => p.startsWith("."))) {
      findings.push({ level: "info", code: "skipped_file", where: rel, message: "Hidden file skipped." });
      continue;
    }
    if (isCoverAsset(rel)) {
      if (size > MAX_COVER_BYTES || !bytes) {
        findings.push({ level: "error", code: "file_too_large", where: rel, message: `The cover image is larger than ${MAX_COVER_BYTES / 1_000_000} MB.` });
      } else assets.set(rel, bytes);
      continue;
    }
    if (!TEXT_FILE.test(parts.at(-1) ?? "")) {
      findings.push({ level: "warning", code: "skipped_file", where: rel, message: "Not a package text file (.md, .csv, .yaml); skipped." });
      continue;
    }
    if (size > MAX_FILE_BYTES || !bytes) {
      findings.push({ level: "error", code: "file_too_large", where: rel, message: `File is larger than ${MAX_FILE_BYTES} bytes.` });
      continue;
    }
    files.set(rel, decoder.decode(bytes));
  }
  return { files, assets, findings };
}

/**
 * Read a content package directory into memory (read-only: nothing in the
 * package is ever moved, changed or deleted).
 */
export async function readPackageDir(dir: string): Promise<Read> {
  const root = path.resolve(dir);
  const st = await stat(root).catch(() => null);
  if (!st?.isDirectory()) {
    return {
      files: new Map(),
      assets: new Map(),
      findings: [{ level: "error", code: "missing_dir", where: dir, message: "Package directory not found." }],
    };
  }
  const entries: PackageEntry[] = [];
  const hidden: Finding[] = [];
  async function walk(abs: string) {
    for (const entry of await readdir(abs, { withFileTypes: true })) {
      const full = path.join(abs, entry.name);
      const rel = path.relative(root, full).split(path.sep).join("/");
      if (entry.name.startsWith(".")) {
        // Not read at all (hidden folders can be large, e.g. .git).
        hidden.push({ level: "info", code: "skipped_file", where: rel, message: "Hidden file skipped." });
        continue;
      }
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) {
        const size = (await stat(full)).size;
        // Oversized and non-text files are reported without being read.
        const bytes =
          (TEXT_FILE.test(entry.name) && size <= MAX_FILE_BYTES) ||
          (isCoverAsset(rel) && size <= MAX_COVER_BYTES)
            ? new Uint8Array(await readFile(full))
            : null;
        entries.push({ path: rel, size, bytes });
      }
    }
  }
  await walk(root);
  const read = packageFromEntries(entries);
  return { files: read.files, assets: read.assets, findings: [...hidden, ...read.findings] };
}

/**
 * Read an uploaded .zip of a package (a zipped folder, or a folder zipped in
 * the browser). A single top folder (SP-220373-js-programmer/…) and macOS
 * __MACOSX/ entries are removed. Unsafe paths, too many entries or too much
 * uncompressed data stop the read before anything is decompressed.
 */
export function readPackageZip(zip: Uint8Array): Read {
  const error = (code: string, message: string): Read => ({
    files: new Map(),
    assets: new Map(),
    findings: [{ level: "error", code, where: "upload", message }],
  });
  let count = 0;
  let total = 0;
  let unsafe = false;
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(zip, {
      filter: (f) => {
        count += 1;
        total += f.originalSize;
        if (/^\/|^[a-z]:|(^|[\\/])\.\.([\\/]|$)/i.test(f.name)) unsafe = true;
        return (
          !unsafe &&
          count <= MAX_ZIP_ENTRIES &&
          total <= MAX_ZIP_TOTAL_BYTES &&
          !f.name.endsWith("/") &&
          !f.name.startsWith("__MACOSX/")
        );
      },
    });
  } catch {
    return error("bad_zip", "This isn't a readable .zip file.");
  }
  if (unsafe) return error("unsafe_path", "The .zip contains a file path outside the package.");
  if (count > MAX_ZIP_ENTRIES) return error("zip_too_many", `The .zip has more than ${MAX_ZIP_ENTRIES} files.`);
  if (total > MAX_ZIP_TOTAL_BYTES) return error("zip_too_large", `The .zip unpacks to more than ${MAX_ZIP_TOTAL_BYTES / 1_000_000} MB.`);

  let entries: PackageEntry[] = Object.entries(raw).map(([name, bytes]) => ({
    path: name.replace(/\\/g, "/"),
    size: bytes.byteLength,
    bytes,
  }));
  // Strip one shared top folder, e.g. "SP-220373-js-programmer/".
  const tops = new Set(entries.map((e) => e.path.split("/")[0]));
  if (tops.size === 1 && entries.every((e) => e.path.includes("/"))) {
    entries = entries.map((e) => ({ ...e, path: e.path.slice(e.path.indexOf("/") + 1) }));
  }
  if (entries.length === 0) return error("empty_zip", "The .zip has no files.");
  return packageFromEntries(entries);
}
