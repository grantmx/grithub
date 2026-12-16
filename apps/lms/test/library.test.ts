import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditLog, libraryOpens, libraryResources } from "db";
import { seedDemo } from "db/seed";
import {
  LIBRARY_ACCEPT,
  fileTypeOf,
  formatSize,
  httpsUrl,
  libraryPathname,
  parseLibraryPathname,
  parseVideoUrl,
  safeFileName,
  safeThumbnail,
  signatureMatches,
  titleFromFileName,
  videoEmbedSrc,
} from "@/lib/library";
import { AccessDeniedError } from "@/lib/server/auth";
import { evidenceStore, putTestObject } from "@/lib/server/evidenceStore";
import {
  type VideoInfoFetcher,
  addLibraryFile,
  addLibraryLink,
  addLibraryVideo,
  deleteLibraryCategory,
  deleteLibraryResource,
  LIBRARY_OTHER,
  LIBRARY_RELATED_MAX,
  learnerLibrary,
  libraryResource,
  libraryUploadPolicy,
  lookupLibraryVideo,
  openLibraryResource,
  recordLibraryPlay,
  reorderLibraryCategories,
  saveLibraryCategory,
  setLibraryResourceShown,
  staffLibrary,
  updateLibraryResource,
} from "@/lib/server/library";
import {
  actorFor,
  auditActions,
  createTestDb,
  makeCtx,
  makeUser,
  type TestDb,
} from "./helpers";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(
    parts.flatMap((p) =>
      typeof p === "string" ? [...new TextEncoder().encode(p)] : p,
    ),
  );
const PDF = bytes("%PDF-1.7\n% fake test file\n");
const ZIP = bytes([0x50, 0x4b, 0x03, 0x04], "fake office file");
const OLE = bytes(
  [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1],
  "fake old office file",
);
const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "fake");
const EXE = bytes("MZ fake program");

describe("library helpers (pure)", () => {
  it("reads YouTube and Vimeo links in their usual shapes", () => {
    const yt = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    for (const u of [
      yt,
      "https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    ]) {
      expect(parseVideoUrl(u), u).toEqual({
        provider: "youtube",
        id: "dQw4w9WgXcQ",
        url: yt,
      });
    }
    expect(parseVideoUrl("https://vimeo.com/76979871")).toEqual({
      provider: "vimeo",
      id: "76979871",
      url: "https://vimeo.com/76979871",
    });
    expect(
      parseVideoUrl("https://vimeo.com/channels/staffpicks/76979871")?.id,
    ).toBe("76979871");
    expect(parseVideoUrl("https://vimeo.com/76979871/a1b2c3d4e5")).toEqual({
      provider: "vimeo",
      id: "76979871",
      hash: "a1b2c3d4e5",
      url: "https://vimeo.com/76979871/a1b2c3d4e5",
    });
    expect(
      parseVideoUrl("https://player.vimeo.com/video/76979871?h=a1b2c3d4e5")
        ?.hash,
    ).toBe("a1b2c3d4e5");
    for (const bad of [
      "https://www.youtube.com/@grithub",
      "https://www.youtube.com/watch?v=short",
      "https://dailymotion.com/video/x7",
      "https://evil.example/youtube.com/watch?v=dQw4w9WgXcQ",
      "javascript:alert(1)",
      "not a link",
    ]) {
      expect(parseVideoUrl(bad), bad).toBeNull();
    }
  });

  it("plays YouTube without cookies and Vimeo with do-not-track", () => {
    expect(videoEmbedSrc({ provider: "youtube", id: "dQw4w9WgXcQ" })).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0",
    );
    expect(
      videoEmbedSrc({ provider: "vimeo", id: "76979871", hash: "a1b2c3d4e5" }),
    ).toBe(
      "https://player.vimeo.com/video/76979871?autoplay=1&dnt=1&h=a1b2c3d4e5",
    );
    expect(safeThumbnail("https://i.ytimg.com/vi/x/hqdefault.jpg")).toBe(
      "https://i.ytimg.com/vi/x/hqdefault.jpg",
    );
    expect(safeThumbnail("https://tracker.example/pixel.gif")).toBeNull();
    expect(safeThumbnail("http://i.vimeocdn.com/x.jpg")).toBeNull();
  });

  it("keeps storage names safe and readable", () => {
    expect(safeFileName("Business Plan (v2) – final.DOCX")).toBe(
      "Business Plan-v2-final.docx",
    );
    expect(safeFileName("Café menu.pdf")).toBe("Cafe menu.pdf");
    expect(safeFileName("../../etc/passwd")).toBe("etc-passwd");
    expect(safeFileName("???.pdf")).toBe("file.pdf");
    const folder = "0f8fad5b-d9cb-469f-a165-70867728950e";
    const path = libraryPathname(folder, "My notes.pdf");
    expect(path).toBe(`library/${folder}/My notes.pdf`);
    expect(parseLibraryPathname(path)).toBe("My notes.pdf");
    for (const bad of [
      "library/not-a-uuid/x.pdf",
      `library/${folder}/../x.pdf`,
      `library/${folder}/a/b.pdf`,
      `guides/${folder}/x.pdf`,
      `library/${folder}/bad?.pdf`,
    ]) {
      expect(parseLibraryPathname(bad), bad).toBeNull();
    }
    expect(titleFromFileName("Business_Plan_Template.docx")).toBe(
      "Business Plan Template",
    );
  });

  it("allows PDF, Word, PowerPoint, Excel, CSV, images and ZIP, and checks their content", () => {
    for (const ext of [
      "pdf",
      "doc",
      "docx",
      "odt",
      "ppt",
      "pptx",
      "xls",
      "xlsx",
      "csv",
      "png",
      "jpg",
      "zip",
    ]) {
      expect(fileTypeOf(`x.${ext}`), ext).not.toBeNull();
      expect(LIBRARY_ACCEPT).toContain(`.${ext}`);
    }
    for (const ext of ["exe", "html", "svg", "js", "mp4", ""])
      expect(fileTypeOf(`x.${ext}`), ext).toBeNull();
    expect(signatureMatches(fileTypeOf("a.pdf")!, PDF)).toBe(true);
    expect(signatureMatches(fileTypeOf("a.pdf")!, EXE)).toBe(false);
    expect(signatureMatches(fileTypeOf("a.docx")!, ZIP)).toBe(true);
    expect(signatureMatches(fileTypeOf("a.docx")!, PDF)).toBe(false);
    expect(signatureMatches(fileTypeOf("a.doc")!, OLE)).toBe(true);
    expect(signatureMatches(fileTypeOf("a.png")!, PNG)).toBe(true);
    expect(
      signatureMatches(fileTypeOf("a.jpg")!, bytes([0xff, 0xd8, 0xff, 0xe0])),
    ).toBe(true);
    expect(
      signatureMatches(fileTypeOf("a.csv")!, bytes("name,score\nA,1\n")),
    ).toBe(true);
    expect(signatureMatches(fileTypeOf("a.csv")!, bytes("a", [0], "b"))).toBe(
      false,
    );
    expect(fileTypeOf("a.pdf")!.viewable).toBe(true);
    expect(fileTypeOf("a.docx")!.viewable).toBe(false);
  });

  it("formats sizes and only accepts https links", () => {
    expect(formatSize(900)).toBe("900 B");
    expect(formatSize(240 * 1024)).toBe("240 KB");
    expect(formatSize(2.4 * 1024 * 1024)).toBe("2.4 MB");
    expect(formatSize(48 * 1024 * 1024)).toBe("48 MB");
    expect(httpsUrl("https://grithub.org.za/x")).toBe(
      "https://grithub.org.za/x",
    );
    expect(httpsUrl("http://example.org")).toBeNull();
    expect(httpsUrl("javascript:alert(1)")).toBeNull();
  });
});

let t: TestDb;
const FOLDER = () => crypto.randomUUID();

/** A fake oEmbed answer per provider, so tests never call YouTube or Vimeo. */
const fakeInfo: VideoInfoFetcher = async (ref) =>
  ref.provider === "youtube"
    ? {
        title: "Fake YouTube talk",
        thumbnailUrl: `https://i.ytimg.com/vi/${ref.id}/hqdefault.jpg`,
      }
    : {
        title: "Fake Vimeo talk",
        thumbnailUrl: "https://i.vimeocdn.com/video/1-d_640",
      };
const failingInfo: VideoInfoFetcher = async () => {
  throw new Error("offline");
};

async function person(opts: Parameters<typeof makeUser>[1] = {}) {
  const ctx = makeCtx(t.db);
  const u = await makeUser(t.db, opts);
  return { ctx, id: u.id, actor: (await actorFor(ctx, u.id)).actor };
}

async function stored(
  name: string,
  content: Uint8Array,
  contentType = fileTypeOf(name)!.mime,
) {
  const pathname = libraryPathname(FOLDER(), name);
  putTestObject(pathname, content, contentType);
  return pathname;
}

beforeAll(async () => {
  process.env.EVIDENCE_STORE = "memory";
  t = await createTestDb();
  await seedDemo(t.db);
});
afterAll(async () => {
  delete process.env.EVIDENCE_STORE;
  await t?.teardown();
});

describe("digital library", () => {
  it("shows every published item to everyone, signed in or not, including learners in no programme", async () => {
    const outsider = await person();
    const lib = await learnerLibrary(outsider.ctx, outsider.actor);
    expect(lib.items.map((i) => i.title)).toEqual(
      expect.arrayContaining([
        "DEMO: Glossary of computer terms (fake link)",
        "DEMO: Further reading on networks (fake link)",
      ]),
    );
    // Public since 2026-12-16 (design.md §14): visitors see the same list.
    const visitor = await learnerLibrary(makeCtx(t.db), null);
    expect(visitor.items.map((i) => i.id).sort()).toEqual(
      lib.items.map((i) => i.id).sort(),
    );
  });

  it("gives each item a public page with its category and more from that category; hidden items are 404 except for staff", async () => {
    const admin = await person({ roles: ["sdp_admin"], passkeys: 1 });
    const cat = await saveLibraryCategory(admin.ctx, admin.actor, {
      name: `Item page ${Date.now()}`,
    });
    const ids: string[] = [];
    for (const n of [1, 2, 3, 4, 5, 6]) {
      ids.push(
        await addLibraryLink(admin.ctx, admin.actor, {
          url: `https://example.org/page-${n}`,
          title: `Item page link ${n} (fake)`,
          description: n === 1 ? "Line one\nLine two" : "",
          categoryIds: [cat],
        }),
      );
    }
    const visitorCtx = makeCtx(t.db);
    const page = await libraryResource(visitorCtx, null, ids[0]!);
    expect(page.item).toMatchObject({
      id: ids[0],
      kind: "link",
      description: "Line one\nLine two",
    });
    expect(page.published).toBe(true);
    expect(page.category).toEqual({ id: cat, name: expect.any(String) });
    expect(page.related).toHaveLength(LIBRARY_RELATED_MAX);
    expect(page.related.map((r) => r.id)).not.toContain(ids[0]);
    for (const r of page.related) expect(r.categoryIds).toContain(cat);

    // Items in no category fall under "Other", with other uncategorised items.
    const loose = await addLibraryLink(admin.ctx, admin.actor, {
      url: "https://example.org/loose",
      title: "Loose link (fake)",
      description: "",
    });
    const other = await libraryResource(visitorCtx, null, loose);
    expect(other.category).toEqual(LIBRARY_OTHER);
    for (const r of other.related) expect(r.categoryIds).toEqual([]);

    await setLibraryResourceShown(admin.ctx, admin.actor, ids[1]!, false);
    await expect(
      libraryResource(visitorCtx, null, ids[1]!),
    ).rejects.toMatchObject({ code: "not_found" });
    const learner = await person();
    await expect(
      libraryResource(learner.ctx, learner.actor, ids[1]!),
    ).rejects.toMatchObject({ code: "not_found" });
    expect(
      (await libraryResource(admin.ctx, admin.actor, ids[1]!)).published,
    ).toBe(false);
    expect(
      (await libraryResource(visitorCtx, null, ids[0]!)).related.map(
        (r) => r.id,
      ),
    ).not.toContain(ids[1]);
    await expect(
      libraryResource(visitorCtx, null, "00000000-0000-4000-8000-000000000000"),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("lets visitors open files, links and videos, counted with no user", async () => {
    const f = await person({ roles: ["facilitator"] });
    const pdf = await addLibraryFile(f.ctx, f.actor, {
      pathname: await stored("Visitor.pdf", PDF),
      title: "Visitor (fake)",
      description: "",
    });
    const visitor = makeCtx(t.db);
    await expect(
      openLibraryResource(visitor, null, pdf, "view"),
    ).resolves.toContain("memory.invalid");
    const opens = await t.db
      .select()
      .from(libraryOpens)
      .where(eq(libraryOpens.resourceId, pdf));
    expect(opens).toEqual([
      expect.objectContaining({ userId: null, kind: "view" }),
    ]);
    const row = (await staffLibrary(f.ctx, f.actor)).items.find(
      (i) => i.id === pdf,
    )!;
    // Visitors add opens but not people (people are signed-in users).
    expect(row).toMatchObject({ people: 0, opens: 1 });
  });

  it("is managed by facilitators, SDP admins and super admins only (admins with a passkey)", async () => {
    const facilitator = await person({ roles: ["facilitator"] });
    const admin = await person({ roles: ["sdp_admin"], passkeys: 1 });
    const publisher = await person({ roles: ["super_admin"], passkeys: 1 });
    for (const p of [facilitator, admin, publisher])
      await expect(staffLibrary(p.ctx, p.actor)).resolves.toBeTruthy();
    const learner = await person();
    const assessor = await person({ roles: ["assessor"], passkeys: 1 });
    const noPasskey = await person({ roles: ["sdp_admin"] });
    for (const p of [learner, assessor, noPasskey]) {
      await expect(staffLibrary(p.ctx, p.actor)).rejects.toBeInstanceOf(
        AccessDeniedError,
      );
      await expect(
        addLibraryLink(p.ctx, p.actor, {
          url: "https://example.org",
          title: "x",
          description: "",
        }),
      ).rejects.toBeInstanceOf(AccessDeniedError);
    }
  });

  it("issues upload tokens for one allowed file type at a library path", async () => {
    const f = await person({ roles: ["facilitator"] });
    const ok = libraryPathname(FOLDER(), "Guide.pdf");
    const policy = await libraryUploadPolicy(f.ctx, f.actor, ok);
    expect(policy).toMatchObject({
      allowedContentTypes: ["application/pdf"],
      maximumSizeInBytes: 50 * 1024 * 1024,
      addRandomSuffix: false,
    });
    expect(
      (
        await libraryUploadPolicy(
          f.ctx,
          f.actor,
          libraryPathname(FOLDER(), "Sheet.xlsx"),
        )
      ).allowedContentTypes,
    ).toEqual([
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ]);
    await expect(
      libraryUploadPolicy(
        f.ctx,
        f.actor,
        libraryPathname(FOLDER(), "tool.exe"),
      ),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      libraryUploadPolicy(f.ctx, f.actor, "evidence/x/Guide.pdf"),
    ).rejects.toMatchObject({ code: "invalid" });
    const learner = await person();
    await expect(
      libraryUploadPolicy(learner.ctx, learner.actor, ok),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("adds a checked file, live straight away; PDFs open to view or download, Word files always download", async () => {
    const f = await person({ roles: ["facilitator"] });
    const pdf = await stored("POPIA basics.pdf", PDF);
    const pdfId = await addLibraryFile(f.ctx, f.actor, {
      pathname: pdf,
      title: "",
      description: "Fake handout",
      categoryIds: [],
    });
    const docx = await stored("CV template.docx", ZIP);
    const docxId = await addLibraryFile(f.ctx, f.actor, {
      pathname: docx,
      title: "CV template (fake)",
      description: "",
    });
    const [row] = await t.db
      .select()
      .from(libraryResources)
      .where(eq(libraryResources.id, pdfId));
    expect(row).toMatchObject({
      kind: "document",
      title: "POPIA basics",
      published: true,
      sizeBytes: PDF.byteLength,
      fileName: "POPIA basics.pdf",
    });
    expect(row!.sha256).toMatch(/^[0-9a-f]{64}$/);

    const learner = await person();
    const items = (await learnerLibrary(learner.ctx, learner.actor)).items;
    expect(items.find((i) => i.id === pdfId)).toMatchObject({
      kind: "document",
      viewable: true,
      meta: expect.stringMatching(/^PDF · \d+ B$/),
    });
    expect(items.find((i) => i.id === docxId)).toMatchObject({
      viewable: false,
      meta: expect.stringMatching(/^Word · /),
    });

    const view = await openLibraryResource(
      learner.ctx,
      learner.actor,
      pdfId,
      "view",
    );
    expect(view).toContain("memory.invalid");
    expect(view).not.toContain("download=1");
    expect(
      await openLibraryResource(learner.ctx, learner.actor, pdfId, "download"),
    ).toContain("download=1");
    expect(
      await openLibraryResource(learner.ctx, learner.actor, docxId, "view"),
    ).toContain("download=1");
    const kinds = await t.db
      .select({ kind: libraryOpens.kind })
      .from(libraryOpens)
      .where(eq(libraryOpens.userId, learner.id));
    expect(kinds.map((k) => k.kind).sort()).toEqual([
      "download",
      "download",
      "view",
    ]);
  });

  it("rejects files whose content or type doesn't match, removes them, and audits ids only", async () => {
    const f = await person({ roles: ["facilitator"] });
    const fake = await stored("Totally a PDF.pdf", EXE);
    await expect(
      addLibraryFile(f.ctx, f.actor, {
        pathname: fake,
        title: "x",
        description: "",
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(await evidenceStore().head(fake)).toBeNull();
    const wrongType = await stored("Sheet.xlsx", ZIP, "application/zip");
    await expect(
      addLibraryFile(f.ctx, f.actor, {
        pathname: wrongType,
        title: "x",
        description: "",
      }),
    ).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(
      addLibraryFile(f.ctx, f.actor, {
        pathname: "library/x/../y.pdf",
        title: "x",
        description: "",
      }),
    ).rejects.toMatchObject({
      code: "invalid",
    });
    const missing = libraryPathname(FOLDER(), "Never uploaded.pdf");
    await expect(
      addLibraryFile(f.ctx, f.actor, {
        pathname: missing,
        title: "x",
        description: "",
      }),
    ).rejects.toThrow(/didn't finish/);
    expect(await auditActions(t.db, f.id)).toEqual([
      "library.file.rejected",
      "library.file.rejected",
    ]);

    const ok = await stored("Notes.pdf", PDF);
    await addLibraryFile(f.ctx, f.actor, {
      pathname: ok,
      title: "Notes (fake)",
      description: "",
    });
    await expect(
      addLibraryFile(f.ctx, f.actor, {
        pathname: ok,
        title: "Again",
        description: "",
      }),
    ).rejects.toThrow(/already in the library/);
    const audits = await t.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.actorId, f.id));
    expect(JSON.stringify(audits.map((a) => a.after))).not.toContain("Notes");
  });

  it("adds YouTube and Vimeo videos from a pasted link, filling in the title and thumbnail", async () => {
    const f = await person({ roles: ["facilitator"] });
    expect(
      await lookupLibraryVideo(
        f.ctx,
        f.actor,
        "https://youtu.be/dQw4w9WgXcQ",
        fakeInfo,
      ),
    ).toEqual({
      provider: "youtube",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      title: "Fake YouTube talk",
      thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    });
    const yt = await addLibraryVideo(
      f.ctx,
      f.actor,
      { url: "https://youtu.be/dQw4w9WgXcQ", title: "", description: "" },
      fakeInfo,
    );
    const vimeo = await addLibraryVideo(
      f.ctx,
      f.actor,
      {
        url: "https://vimeo.com/76979871/a1b2c3d4e5",
        title: "My own title",
        description: "",
      },
      fakeInfo,
    );
    // The lookup failing: YouTube still gets its standard thumbnail, and a typed title is enough.
    const offline = await addLibraryVideo(
      f.ctx,
      f.actor,
      {
        url: "https://youtu.be/aaaaaaaaaaa",
        title: "Typed title",
        description: "",
      },
      failingInfo,
    );
    await expect(
      addLibraryVideo(
        f.ctx,
        f.actor,
        { url: "https://vimeo.com/1", title: "", description: "" },
        failingInfo,
      ),
    ).rejects.toThrow(/title/);
    await expect(
      addLibraryVideo(
        f.ctx,
        f.actor,
        { url: "https://example.org/video", title: "x", description: "" },
        fakeInfo,
      ),
    ).rejects.toThrow(/YouTube or Vimeo/);

    const learner = await person();
    const items = (await learnerLibrary(learner.ctx, learner.actor)).items;
    expect(items.find((i) => i.id === yt)).toMatchObject({
      title: "Fake YouTube talk",
      meta: "YouTube",
      video: {
        provider: "youtube",
        embedSrc:
          "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0",
      },
    });
    expect(items.find((i) => i.id === vimeo)).toMatchObject({
      title: "My own title",
      video: {
        embedSrc:
          "https://player.vimeo.com/video/76979871?autoplay=1&dnt=1&h=a1b2c3d4e5",
        thumbnailUrl: "https://i.vimeocdn.com/video/1-d_640",
      },
    });
    expect(items.find((i) => i.id === offline)?.video?.thumbnailUrl).toBe(
      "https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg",
    );

    await recordLibraryPlay(learner.ctx, learner.actor, yt);
    await expect(
      openLibraryResource(learner.ctx, learner.actor, yt, "open"),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("adds https links that open in a new tab and count the open", async () => {
    const f = await person({ roles: ["facilitator"] });
    await expect(
      addLibraryLink(f.ctx, f.actor, {
        url: "http://example.org",
        title: "Insecure",
        description: "",
      }),
    ).rejects.toThrow(/https/);
    await expect(
      addLibraryLink(f.ctx, f.actor, {
        url: "https://example.org",
        title: " ",
        description: "",
      }),
    ).rejects.toThrow(/title/);
    const id = await addLibraryLink(f.ctx, f.actor, {
      url: "https://example.org/guide",
      title: "Fake guide",
      description: "",
    });
    const learner = await person();
    expect(
      (await learnerLibrary(learner.ctx, learner.actor)).items.find(
        (i) => i.id === id,
      ),
    ).toMatchObject({ kind: "link", meta: "example.org" });
    expect(
      await openLibraryResource(learner.ctx, learner.actor, id, "open"),
    ).toBe("https://example.org/guide");
    await expect(
      recordLibraryPlay(learner.ctx, learner.actor, id),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("groups items into ordered categories; only an empty category can be deleted", async () => {
    const admin = await person({ roles: ["sdp_admin"], passkeys: 1 });
    const careers = await saveLibraryCategory(admin.ctx, admin.actor, {
      name: "Careers (fake)",
    });
    const coding = await saveLibraryCategory(admin.ctx, admin.actor, {
      name: "Coding (fake)",
    });
    await expect(
      saveLibraryCategory(admin.ctx, admin.actor, { name: "careers (FAKE)" }),
    ).rejects.toThrow(/already exists/);
    await expect(
      saveLibraryCategory(admin.ctx, admin.actor, { name: "x".repeat(61) }),
    ).rejects.toThrow(/60/);
    const all = (await staffLibrary(admin.ctx, admin.actor)).categories.map(
      (c) => c.id,
    );
    await reorderLibraryCategories(admin.ctx, admin.actor, [
      coding,
      ...all.filter((id) => id !== coding),
    ]);
    await expect(
      reorderLibraryCategories(admin.ctx, admin.actor, [coding]),
    ).rejects.toThrow(/changed/);
    await saveLibraryCategory(admin.ctx, admin.actor, {
      id: careers,
      name: "Careers and work (fake)",
    });

    const link = await addLibraryLink(admin.ctx, admin.actor, {
      url: "https://example.org/cv",
      title: "CV tips (fake)",
      description: "",
      categoryIds: [careers, coding, careers],
    });
    await expect(
      addLibraryLink(admin.ctx, admin.actor, {
        url: "https://example.org",
        title: "x",
        description: "",
        categoryIds: [careers, crypto.randomUUID()],
      }),
    ).rejects.toThrow(/category you picked no longer exists/);
    const learner = await person();
    const lib = await learnerLibrary(learner.ctx, learner.actor);
    expect(lib.categories[0]!.name).toBe("Coding (fake)");
    expect(lib.categories.map((c) => c.name)).toContain(
      "Careers and work (fake)",
    );
    // In both categories (duplicates ignored), in the categories' order.
    expect(lib.items.find((i) => i.id === link)?.categoryIds).toEqual([
      coding,
      careers,
    ]);

    await expect(
      deleteLibraryCategory(admin.ctx, admin.actor, careers),
    ).rejects.toThrow(/Take it out of it first/);
    await updateLibraryResource(admin.ctx, admin.actor, {
      id: link,
      title: "CV tips (fake)",
      description: "",
      categoryIds: [coding],
    });
    expect(
      (await learnerLibrary(learner.ctx, learner.actor)).items.find(
        (i) => i.id === link,
      )?.categoryIds,
    ).toEqual([coding]);
    await updateLibraryResource(admin.ctx, admin.actor, {
      id: link,
      title: "CV tips (fake)",
      description: "",
      categoryIds: [],
    });
    await deleteLibraryCategory(admin.ctx, admin.actor, careers);
    await deleteLibraryCategory(admin.ctx, admin.actor, coding);
    expect(
      (await learnerLibrary(learner.ctx, learner.actor)).categories.map(
        (c) => c.id,
      ),
    ).not.toContain(careers);
  });

  it("edits titles and addresses; a new video link refreshes the thumbnail", async () => {
    const f = await person({ roles: ["facilitator"] });
    const link = await addLibraryLink(f.ctx, f.actor, {
      url: "https://example.org/a",
      title: "A (fake)",
      description: "",
    });
    await updateLibraryResource(f.ctx, f.actor, {
      id: link,
      title: "B (fake)",
      description: "Now with notes",
      url: "https://example.org/b",
    });
    await expect(
      updateLibraryResource(f.ctx, f.actor, {
        id: link,
        title: "B",
        description: "",
        url: "ftp://example.org",
      }),
    ).rejects.toThrow(/https/);
    const video = await addLibraryVideo(
      f.ctx,
      f.actor,
      { url: "https://youtu.be/dQw4w9WgXcQ", title: "", description: "" },
      fakeInfo,
    );
    await updateLibraryResource(
      f.ctx,
      f.actor,
      {
        id: video,
        title: "Moved to Vimeo",
        description: "",
        url: "https://vimeo.com/76979871",
      },
      fakeInfo,
    );
    const [l, v] = await Promise.all([
      t.db.select().from(libraryResources).where(eq(libraryResources.id, link)),
      t.db
        .select()
        .from(libraryResources)
        .where(eq(libraryResources.id, video)),
    ]);
    expect(l[0]).toMatchObject({
      title: "B (fake)",
      description: "Now with notes",
      url: "https://example.org/b",
      updatedBy: f.id,
    });
    expect(v[0]).toMatchObject({
      videoProvider: "vimeo",
      videoId: "76979871",
      thumbnailUrl: "https://i.vimeocdn.com/video/1-d_640",
    });
    // Another facilitator may edit it too (any staff can edit anything).
    const other = await person({ roles: ["facilitator"] });
    await updateLibraryResource(other.ctx, other.actor, {
      id: link,
      title: "C (fake)",
      description: "",
    });
  });

  it("hides items from learners (staff can still open them) and counts people and opens, never names", async () => {
    const f = await person({ roles: ["facilitator"] });
    const pdf = await addLibraryFile(f.ctx, f.actor, {
      pathname: await stored("Counted.pdf", PDF),
      title: "Counted (fake)",
      description: "",
    });
    const [a, b] = [await person(), await person()];
    await openLibraryResource(a.ctx, a.actor, pdf, "view");
    await openLibraryResource(a.ctx, a.actor, pdf, "download");
    await openLibraryResource(b.ctx, b.actor, pdf, "view");
    const row = (await staffLibrary(f.ctx, f.actor)).items.find(
      (i) => i.id === pdf,
    )!;
    expect(row).toMatchObject({ people: 2, opens: 3, published: true });
    expect(JSON.stringify(row)).not.toMatch(new RegExp(`${a.id}|${b.id}`));

    await setLibraryResourceShown(f.ctx, f.actor, pdf, false);
    expect(
      (await learnerLibrary(a.ctx, a.actor)).items.map((i) => i.id),
    ).not.toContain(pdf);
    await expect(
      openLibraryResource(a.ctx, a.actor, pdf, "view"),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      openLibraryResource(f.ctx, f.actor, pdf, "view"),
    ).resolves.toContain("memory.invalid");
    await setLibraryResourceShown(f.ctx, f.actor, pdf, true);
    expect(
      (await learnerLibrary(a.ctx, a.actor)).items.map((i) => i.id),
    ).toContain(pdf);
    expect(await auditActions(t.db, f.id)).toEqual(
      expect.arrayContaining([
        "library.resource.added",
        "library.resource.hidden",
        "library.resource.shown",
      ]),
    );
  });

  it("deletes an item with its stored file and its open counts", async () => {
    const f = await person({ roles: ["facilitator"] });
    const pathname = await stored("Delete me.pdf", PDF);
    const id = await addLibraryFile(f.ctx, f.actor, {
      pathname,
      title: "Delete me (fake)",
      description: "",
    });
    const learner = await person();
    await openLibraryResource(learner.ctx, learner.actor, id, "view");
    await deleteLibraryResource(f.ctx, f.actor, id);
    expect(await evidenceStore().head(pathname)).toBeNull();
    expect(
      await t.db
        .select()
        .from(libraryOpens)
        .where(eq(libraryOpens.resourceId, id)),
    ).toEqual([]);
    await expect(
      openLibraryResource(learner.ctx, learner.actor, id, "view"),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      deleteLibraryResource(f.ctx, f.actor, id),
    ).rejects.toMatchObject({ code: "not_found" });
    expect(await auditActions(t.db, f.id)).toContain(
      "library.resource.deleted",
    );
  });
});
