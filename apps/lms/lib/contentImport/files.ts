import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { PackageFiles } from "./parse";
import type { Finding } from "./text";

const MAX_FILE_BYTES = 2_000_000;
const TEXT_FILE = /\.(md|csv|ya?ml|txt)$/i;

/**
 * Read a content package directory into memory (read-only: nothing in the
 * package is ever moved, changed or deleted). Hidden files (.DS_Store) and
 * non-text files are skipped and reported.
 */
export async function readPackageDir(dir: string): Promise<{ files: PackageFiles; findings: Finding[] }> {
  const files: PackageFiles = new Map();
  const findings: Finding[] = [];
  const root = path.resolve(dir);
  const st = await stat(root).catch(() => null);
  if (!st?.isDirectory()) {
    findings.push({ level: "error", code: "missing_dir", where: dir, message: "Package directory not found." });
    return { files, findings };
  }
  async function walk(abs: string) {
    for (const entry of await readdir(abs, { withFileTypes: true })) {
      const full = path.join(abs, entry.name);
      const rel = path.relative(root, full).split(path.sep).join("/");
      if (entry.name.startsWith(".")) {
        findings.push({ level: "info", code: "skipped_file", where: rel, message: "Hidden file skipped." });
        continue;
      }
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        if (!TEXT_FILE.test(entry.name)) {
          findings.push({ level: "warning", code: "skipped_file", where: rel, message: "Not a package text file (.md, .csv, .yaml); skipped." });
          continue;
        }
        const size = (await stat(full)).size;
        if (size > MAX_FILE_BYTES) {
          findings.push({ level: "error", code: "file_too_large", where: rel, message: `File is larger than ${MAX_FILE_BYTES} bytes.` });
          continue;
        }
        files.set(rel, await readFile(full, "utf8"));
      }
    }
  }
  await walk(root);
  return { files, findings };
}
