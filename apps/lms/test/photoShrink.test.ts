import { describe, expect, it } from "vitest";
import { fitWithin, isShrinkablePhoto, jpegName, PHOTO_MAX_SIDE } from "@/lib/photoShrink";

/** Photos are shrunk to about 2500 px before upload (design.md §14, 2026-12-10). */
describe("photo shrinking", () => {
  it("shrinks photos only, never PNGs (screenshots, diagrams) or documents", () => {
    for (const t of ["image/jpeg", "image/webp", "image/heic", "image/heif"]) expect(isShrinkablePhoto(t)).toBe(true);
    for (const t of ["image/png", "application/pdf", "application/zip", "text/plain", ""]) expect(isShrinkablePhoto(t)).toBe(false);
  });

  it("fits the longest side to 2500 px and keeps the shape; small photos stay as they are", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: PHOTO_MAX_SIDE, height: 1875, scaled: true });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1875, height: PHOTO_MAX_SIDE, scaled: true });
    expect(fitWithin(1600, 1200)).toEqual({ width: 1600, height: 1200, scaled: false });
    expect(fitWithin(2500, 10)).toMatchObject({ scaled: false });
  });

  it("names the result .jpg", () => {
    expect(jpegName("IMG_0042.HEIC")).toBe("IMG_0042.jpg");
    expect(jpegName("site.photo.webp")).toBe("site.photo.jpg");
    expect(jpegName("noext")).toBe("noext.jpg");
    expect(jpegName(".hidden")).toBe(".hidden.jpg");
  });
});
