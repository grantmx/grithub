import { describe, expect, it } from "vitest";
import {
  importedCourseHref,
  readImportedNotice,
} from "@/lib/contentImport/importedNotice";

const parse = (href: string) =>
  readImportedNotice(
    Object.fromEntries(new URL(href, "http://lms.test").searchParams),
  );

describe("upload confirmation on the course edit page", () => {
  it("goes to the course's edit page and reads back what was saved", () => {
    const notice = { update: true, shortCourse: true, keptLmsEdits: 3 };
    const href = importedCourseHref("q1", notice);
    expect(href.startsWith("/admin/courses/q1/edit?")).toBe(true);
    expect(parse(href)).toEqual(notice);
  });

  it("shows nothing on an ordinary visit or an unknown value", () => {
    expect(readImportedNotice({})).toBeNull();
    expect(readImportedNotice({ imported: "yes" })).toBeNull();
  });

  it("ignores a kept count that isn't a positive whole number", () => {
    for (const kept of ["-1", "1.5", "abc"]) {
      expect(readImportedNotice({ imported: "new", kept })?.keptLmsEdits).toBe(0);
    }
  });
});
