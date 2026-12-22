import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { type DroppedEntry, filesFromEntries, isZipName, zipPicked } from "@/lib/contentImport/pick";

const fileEntry = (path: string, text: string): DroppedEntry => ({
  isFile: true,
  isDirectory: false,
  name: path.split("/").pop()!,
  fullPath: `/${path}`,
  file: (ok) => ok(new File([text], path.split("/").pop()!)),
});

/** A folder whose reader hands out children `batch` at a time, like the browser does. */
const dirEntry = (path: string, children: DroppedEntry[], batch = 2): DroppedEntry => ({
  isFile: false,
  isDirectory: true,
  name: path.split("/").pop()!,
  fullPath: `/${path}`,
  createReader: () => {
    let i = 0;
    return {
      readEntries: (ok) => {
        const next = children.slice(i, i + batch);
        i += batch;
        ok(next);
      },
    };
  },
});

describe("Import a course: picked and dropped packages", () => {
  it("reads every file in a dropped folder, across reader batches and sub-folders", async () => {
    const root = dirEntry("course", [
      fileEntry("course/qualification.yaml", "a"),
      dirEntry("course/modules", [
        fileEntry("course/modules/one.md", "b"),
        fileEntry("course/modules/two.md", "c"),
        fileEntry("course/modules/three.md", "d"),
      ]),
      fileEntry("course/glossary.csv", "e"),
    ]);
    const files = await filesFromEntries([root]);
    expect(files.map((f) => f.path).sort()).toEqual([
      "course/glossary.csv",
      "course/modules/one.md",
      "course/modules/three.md",
      "course/modules/two.md",
      "course/qualification.yaml",
    ]);
  });

  it("skips hidden files and folders", async () => {
    const root = dirEntry("course", [
      fileEntry("course/.DS_Store", "x"),
      dirEntry("course/.git", [fileEntry("course/.git/config", "y")]),
      fileEntry("course/qualification.yaml", "a"),
    ]);
    const picked = await zipPicked(await filesFromEntries([root]));
    expect(picked?.name).toBe("course");
    expect(picked?.files).toBe(1);
    expect(Object.keys(unzipSync(new Uint8Array(await picked!.zip.arrayBuffer())))).toEqual(["course/qualification.yaml"]);
  });

  it("returns null for a folder with nothing in it", async () => {
    expect(await zipPicked(await filesFromEntries([dirEntry("empty", [])]))).toBeNull();
  });

  it("recognises .zip names in any case", () => {
    expect(isZipName("Course.ZIP")).toBe(true);
    expect(isZipName("course.zip.txt")).toBe(false);
  });
});
