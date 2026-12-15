import { deflateRawSync } from "node:zlib";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { libraryResources } from "db";
import {
  libraryPathname,
  parsePicturePathname,
  picturePathname,
  tileFor,
} from "@/lib/library";
import { AccessDeniedError } from "@/lib/server/auth";
import { evidenceStore, putTestObject } from "@/lib/server/evidenceStore";
import {
  addLibraryFile,
  addLibraryLink,
  addLibraryVideo,
  deleteLibraryResource,
  learnerLibrary,
  libraryUploadPolicy,
  setLibraryResourceShown,
  staffLibrary,
} from "@/lib/server/library";
import {
  type SafeFetch,
  type ThumbDeps,
  fillMissingLibraryThumbnails,
  isPublicAddress,
  libraryThumbnailBytes,
  makeAutomaticThumbnail,
  readZipEntry,
  refreshLibraryPicture,
  resetLibraryPicture,
  safeFetch,
  setLibraryPicture,
  siteImages,
  toThumb,
} from "@/lib/server/libraryThumbs";
import {
  actorFor,
  auditActions,
  createTestDb,
  makeCtx,
  makeUser,
  type TestDb,
} from "./helpers";

/** A small real image (sharp makes it), so pictures go through the real resize. */
async function image(
  format: "png" | "jpeg",
  width = 300,
  height = 200,
): Promise<Uint8Array> {
  const buf = await sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 200, g: 40, b: 60 },
    },
  })
    [format]()
    .toBuffer();
  return new Uint8Array(buf);
}

/** A minimal zip with the given entries (stored, or deflated when `deflate`). */
function zip(entries: Record<string, Uint8Array>, deflate = false): Uint8Array {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const [name, raw] of Object.entries(entries)) {
    const data = deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const n = enc.encode(name);
    const local = new Uint8Array(30 + n.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, deflate ? 8 : 0, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, n.length, true);
    local.set(n, 30);
    local.set(data, 30 + n.length);
    const central = new Uint8Array(46 + n.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, deflate ? 8 : 0, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, n.length, true);
    cv.setUint32(42, offset, true);
    central.set(n, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const cdSize = centrals.reduce((a, c) => a + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centrals.length, true);
  ev.setUint16(10, centrals.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let p = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

const html = (head: string) =>
  new TextEncoder().encode(
    `<!doctype html><html><head>${head}</head><body>Fake</body></html>`,
  );

/** A fake web: page and image responses by address; anything else fails. */
function fakeWeb(
  pages: Record<string, { bytes: Uint8Array; type: string }>,
): SafeFetch {
  return async (url) => {
    const hit = pages[url];
    if (!hit) throw new Error(`no fake page for ${url}`);
    return { bytes: hit.bytes, contentType: hit.type, url };
  };
}

describe("library pictures (pure parts)", () => {
  it("only fetches public addresses", () => {
    for (const ip of ["8.8.8.8", "41.0.0.1", "2606:4700::1111"])
      expect(isPublicAddress(ip), ip).toBe(true);
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:10.0.0.1",
      "not-an-ip",
    ]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
  });

  it("refuses http, other ports and private hosts before sending anything", async () => {
    const opts = { maxBytes: 1000, accept: "*/*" };
    await expect(safeFetch("http://example.org/", opts)).rejects.toThrow(
      /not allowed/,
    );
    await expect(safeFetch("https://example.org:8443/", opts)).rejects.toThrow(
      /not allowed/,
    );
    await expect(safeFetch("https://127.0.0.1/", opts)).rejects.toThrow(
      /not public/,
    );
    await expect(safeFetch("https://[::1]/", opts)).rejects.toThrow(
      /not public/,
    );
    await expect(safeFetch("https://localhost/", opts)).rejects.toThrow(
      /not public/,
    );
  });

  it("reads a page's share image and app icon", () => {
    const page = `<meta property="og:title" content="x"><meta content="/img/share.png?a=1&amp;b=2" property="og:image">
      <link rel="icon" href="/favicon.ico"><link rel="apple-touch-icon" sizes="180x180" href="https://cdn.example.org/touch.png">`;
    expect(siteImages(page, "https://example.org/jobs/")).toEqual({
      image: "https://example.org/img/share.png?a=1&b=2",
      icon: "https://cdn.example.org/touch.png",
    });
    expect(
      siteImages(
        `<meta name="twitter:image" content="http://insecure.example/x.png">`,
        "https://example.org/",
      ),
    ).toEqual({
      image: null,
      icon: null,
    });
  });

  it("reads one named entry from a zip, stored or deflated", () => {
    const pic = new TextEncoder().encode("picture bytes");
    for (const deflate of [false, true]) {
      const z = zip(
        {
          "word/document.xml": new TextEncoder().encode("<doc/>"),
          "docProps/thumbnail.jpeg": pic,
        },
        deflate,
      );
      expect(readZipEntry(z, ["docProps/thumbnail.jpeg"])).toEqual(pic);
      expect(readZipEntry(z, ["missing.png"])).toBeNull();
    }
    expect(
      readZipEntry(new TextEncoder().encode("not a zip"), ["x"]),
    ).toBeNull();
  });

  it("makes 640×360 JPEGs and type tiles", async () => {
    const meta = await sharp(
      Buffer.from(await toThumb(await image("png", 1000, 1000))),
    ).metadata();
    expect(meta).toMatchObject({ width: 640, height: 360, format: "jpeg" });
    expect(tileFor("document", "Plan.docx")).toEqual({
      tone: "word",
      label: "WORD",
    });
    expect(tileFor("document", "Budget.xlsx")).toEqual({
      tone: "excel",
      label: "EXCEL",
    });
    expect(tileFor("document", "Starter.zip")).toEqual({
      tone: "zip",
      label: "ZIP",
    });
    expect(tileFor("link", null, "pnet.co.za")).toEqual({
      tone: "link",
      label: "pnet.co.za",
    });
    const folder = crypto.randomUUID();
    expect(
      parsePicturePathname(picturePathname(folder, "Cover photo.JPG")),
    ).toBe("Cover photo.jpg");
    expect(parsePicturePathname(`library-pictures/${folder}/x.pdf`)).toBeNull();
    expect(parsePicturePathname(libraryPathname(folder, "x.png"))).toBeNull();
  });
});

let t: TestDb;

async function person(opts: Parameters<typeof makeUser>[1] = {}) {
  const ctx = makeCtx(t.db);
  const u = await makeUser(t.db, opts);
  return { ctx, id: u.id, actor: (await actorFor(ctx, u.id)).actor };
}

async function addFile(
  f: Awaited<ReturnType<typeof person>>,
  name: string,
  bytes: Uint8Array,
  mime: string,
) {
  const pathname = libraryPathname(crypto.randomUUID(), name);
  putTestObject(pathname, bytes, mime);
  return addLibraryFile(f.ctx, f.actor, {
    pathname,
    title: `${name} (fake)`,
    description: "",
  });
}

const noWeb: ThumbDeps = {
  fetchUrl: async () => Promise.reject(new Error("offline")),
};

beforeAll(async () => {
  process.env.EVIDENCE_STORE = "memory";
  t = await createTestDb();
});
afterAll(async () => {
  delete process.env.EVIDENCE_STORE;
  await t?.teardown();
});

describe("library pictures", () => {
  it("makes pictures for images and Office files with a saved preview; others show their type tile", async () => {
    const f = await person({ roles: ["facilitator"] });
    const png = await addFile(f, "Poster.png", await image("png"), "image/png");
    const pptx = await addFile(
      f,
      "Talk.pptx",
      zip(
        {
          "ppt/presentation.xml": new TextEncoder().encode("<p/>"),
          "docProps/thumbnail.jpeg": await image("jpeg"),
        },
        true,
      ),
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    );
    const docx = await addFile(
      f,
      "Plan.docx",
      zip({ "word/document.xml": new TextEncoder().encode("<d/>") }),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    const pdf = await addFile(
      f,
      "Guide.pdf",
      new TextEncoder().encode("%PDF-1.7 fake"),
      "application/pdf",
    );

    expect(await makeAutomaticThumbnail(f.ctx, png, noWeb)).toBe("made");
    expect(await makeAutomaticThumbnail(f.ctx, pptx, noWeb)).toBe("made");
    expect(await makeAutomaticThumbnail(f.ctx, docx, noWeb)).toBe("none");
    // No PDF renderer installed: the tile. With one, page 1 becomes the picture.
    expect(await makeAutomaticThumbnail(f.ctx, pdf, noWeb)).toBe("none");
    const page1 = await image("png", 600, 800);
    expect(
      await makeAutomaticThumbnail(f.ctx, pdf, {
        ...noWeb,
        renderPdf: async () => page1,
      }),
    ).toBe("made");

    const learner = await person();
    const items = (await learnerLibrary(learner.ctx, learner.actor)).items;
    const byId = (id: string) => items.find((i) => i.id === id)!;
    expect(byId(png).thumbnail).toMatch(
      new RegExp(`^/library/${png}/thumbnail\\?v=[0-9a-f]{16}$`),
    );
    expect(byId(docx)).toMatchObject({
      thumbnail: null,
      tile: { tone: "word", label: "WORD" },
    });
    const served = await libraryThumbnailBytes(
      learner.ctx,
      learner.actor,
      pptx,
    );
    expect((await sharp(Buffer.from(served)).metadata()).width).toBe(640);
    await expect(
      libraryThumbnailBytes(learner.ctx, learner.actor, docx),
    ).rejects.toMatchObject({ code: "not_found" });

    // Hidden items' pictures are hidden too; deleting removes the stored picture.
    await setLibraryResourceShown(f.ctx, f.actor, png, false);
    await expect(
      libraryThumbnailBytes(learner.ctx, learner.actor, png),
    ).rejects.toMatchObject({ code: "not_found" });
    const [row] = await t.db
      .select()
      .from(libraryResources)
      .where(eq(libraryResources.id, png));
    await deleteLibraryResource(f.ctx, f.actor, png);
    expect(await evidenceStore().head(row!.thumbnailKey!)).toBeNull();
  });

  it("uses a website's share image, else its icon, else the tile", async () => {
    const f = await person({ roles: ["facilitator"] });
    const share = await image("jpeg", 1200, 630);
    const web = fakeWeb({
      "https://jobs.example.org/": {
        bytes: html(`<meta property="og:image" content="/share.jpg">`),
        type: "text/html; charset=utf-8",
      },
      "https://jobs.example.org/share.jpg": {
        bytes: share,
        type: "image/jpeg",
      },
      "https://icon.example.org/": {
        bytes: html(`<link rel="apple-touch-icon" href="/touch.png">`),
        type: "text/html",
      },
      "https://icon.example.org/touch.png": {
        bytes: await image("png", 180, 180),
        type: "image/png",
      },
      "https://plain.example.org/": { bytes: html(""), type: "text/html" },
    });
    const ids = {
      share: await addLibraryLink(f.ctx, f.actor, {
        url: "https://jobs.example.org/",
        title: "Jobs (fake)",
        description: "",
      }),
      icon: await addLibraryLink(f.ctx, f.actor, {
        url: "https://icon.example.org/",
        title: "Icon (fake)",
        description: "",
      }),
      plain: await addLibraryLink(f.ctx, f.actor, {
        url: "https://plain.example.org/",
        title: "Plain (fake)",
        description: "",
      }),
      down: await addLibraryLink(f.ctx, f.actor, {
        url: "https://down.example.org/",
        title: "Down (fake)",
        description: "",
      }),
    };
    expect(
      await makeAutomaticThumbnail(f.ctx, ids.share, { fetchUrl: web }),
    ).toBe("made");
    expect(
      await makeAutomaticThumbnail(f.ctx, ids.icon, { fetchUrl: web }),
    ).toBe("made");
    expect(
      await makeAutomaticThumbnail(f.ctx, ids.plain, { fetchUrl: web }),
    ).toBe("none");
    expect(
      await makeAutomaticThumbnail(f.ctx, ids.down, { fetchUrl: web }),
    ).toBe("none");
    const [down] = await t.db
      .select()
      .from(libraryResources)
      .where(eq(libraryResources.id, ids.down));
    expect(down!.thumbnailCheckedAt).not.toBeNull();
  });

  it("the daily job fills in missing pictures and retries failures only after 7 days", async () => {
    const f = await person({ roles: ["facilitator"] });
    const img = await addFile(f, "Later.png", await image("png"), "image/png");
    const link = await addLibraryLink(f.ctx, f.actor, {
      url: "https://later.example.org/",
      title: "Later (fake)",
      description: "",
    });
    const first = await fillMissingLibraryThumbnails(makeCtx(t.db), noWeb, 500);
    expect(first.made).toBeGreaterThanOrEqual(1);
    const [i] = await t.db
      .select()
      .from(libraryResources)
      .where(eq(libraryResources.id, img));
    expect(i!.thumbnailKey).not.toBeNull();
    // The link failed: not tried again tomorrow, but tried again in 8 days.
    const tomorrow = makeCtx(t.db, {
      now: () => new Date(Date.now() + 86_400_000),
    });
    const web = fakeWeb({
      "https://later.example.org/": {
        bytes: html(`<meta property="og:image" content="/s.png">`),
        type: "text/html",
      },
      "https://later.example.org/s.png": {
        bytes: await image("png"),
        type: "image/png",
      },
    });
    await fillMissingLibraryThumbnails(tomorrow, { fetchUrl: web }, 500);
    const [stillNone] = await t.db
      .select()
      .from(libraryResources)
      .where(eq(libraryResources.id, link));
    expect(stillNone!.thumbnailKey).toBeNull();
    await fillMissingLibraryThumbnails(
      makeCtx(t.db, { now: () => new Date(Date.now() + 8 * 86_400_000) }),
      { fetchUrl: web },
      500,
    );
    const [made] = await t.db
      .select()
      .from(libraryResources)
      .where(eq(libraryResources.id, link));
    expect(made!.thumbnailKey).not.toBeNull();
  });

  it("lets staff use their own picture (checked and cropped), keeps it on refresh, and go back to automatic", async () => {
    const f = await person({ roles: ["facilitator"] });
    const doc = await addFile(
      f,
      "Template.docx",
      zip({ "word/document.xml": new TextEncoder().encode("<d/>") }),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    const video = await addLibraryVideo(
      f.ctx,
      f.actor,
      {
        url: "https://youtu.be/dQw4w9WgXcQ",
        title: "Fake talk",
        description: "",
      },
      async () => ({ title: null, thumbnailUrl: null }),
    );
    const upload = picturePathname(crypto.randomUUID(), "Cover.png");
    expect(
      (await libraryUploadPolicy(f.ctx, f.actor, upload)).allowedContentTypes,
    ).toEqual(["image/png"]);
    expect(
      (await libraryUploadPolicy(f.ctx, f.actor, upload)).maximumSizeInBytes,
    ).toBe(5 * 1024 * 1024);
    putTestObject(upload, await image("png", 800, 800), "image/png");
    await setLibraryPicture(f.ctx, f.actor, doc, upload);
    expect(await evidenceStore().head(upload)).toBeNull();
    expect(await refreshLibraryPicture(f.ctx, f.actor, doc, noWeb)).toBe(
      "custom",
    );

    const fake = picturePathname(crypto.randomUUID(), "Fake.png");
    putTestObject(
      fake,
      new TextEncoder().encode("MZ not a picture"),
      "image/png",
    );
    await expect(setLibraryPicture(f.ctx, f.actor, doc, fake)).rejects.toThrow(
      /PNG or JPG/,
    );
    expect(await evidenceStore().head(fake)).toBeNull();

    // A video's own picture replaces YouTube's.
    const vUpload = picturePathname(crypto.randomUUID(), "Still.jpg");
    putTestObject(vUpload, await image("jpeg"), "image/jpeg");
    await setLibraryPicture(f.ctx, f.actor, video, vUpload);
    const staff = (await staffLibrary(f.ctx, f.actor)).items;
    expect(staff.find((i) => i.id === doc)).toMatchObject({
      customPicture: true,
      thumbnail: expect.stringContaining("/thumbnail?v="),
    });
    expect(staff.find((i) => i.id === video)?.thumbnail).toContain(
      `/library/${video}/thumbnail`,
    );

    expect(await resetLibraryPicture(f.ctx, f.actor, doc, noWeb)).toBe("none");
    expect(await resetLibraryPicture(f.ctx, f.actor, video, noWeb)).toBe(
      "none",
    );
    const after = (await staffLibrary(f.ctx, f.actor)).items;
    expect(after.find((i) => i.id === doc)).toMatchObject({
      customPicture: false,
      thumbnail: null,
    });
    expect(after.find((i) => i.id === video)?.thumbnail).toBe(
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    );
    expect(await auditActions(t.db, f.id)).toEqual(
      expect.arrayContaining([
        "library.picture.changed",
        "library.picture.rejected",
        "library.picture.reset",
      ]),
    );

    const learner = await person();
    await expect(
      setLibraryPicture(learner.ctx, learner.actor, doc, upload),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(
      refreshLibraryPicture(learner.ctx, learner.actor, doc, noWeb),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });
});
