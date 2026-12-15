import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { aboutDuration, assessmentText, courseFacts } from "@/lib/courseFacts";
import { formatPrice } from "@/lib/courseOffer";
import type { PublicCourse } from "@/lib/server/coursePublic";
import { fileSize, inlineSegs, renderSyllabusPdf, syllabusFor } from "@/lib/server/syllabusPdf";
import { ORG } from "@/lib/tenant";

// Course page facts and the syllabus PDF (ADR-023; design.md §14,
// 2026-12-06). No database. All content is made up.

const course = (over: Partial<PublicCourse> = {}): PublicCourse => ({
  id: "11111111-1111-4111-8111-111111111111",
  title: "Podcasting Basics",
  subtitle: "Plan, record and publish your first episode",
  summary: "Your first podcast, start to finish.",
  overview: "## Who it's for\n\nAnyone with a phone.\n\n## Skills you will gain\n\n1. **Plan a show:** pick a topic and format.\n2. **Record clearly:** choose a quiet room.\n\n## Requirements\n\n- A phone\n- Headphones",
  kind: "short_course",
  nqfLevel: null,
  priceCents: null,
  priceNote: null,
  cover: null,
  modules: [
    {
      number: 1,
      title: "Planning your show",
      kind: "knowledge",
      practicalTasks: 0,
      minutes: 70,
      lessons: [
        { title: "Choosing a topic", minutes: 30, outcomes: ["Pick a topic you can sustain."] },
        { title: "Naming your show", minutes: 40, outcomes: ["Write a clear show name."] },
      ],
    },
    { number: 2, title: "Recording", kind: "knowledge", practicalTasks: 0, minutes: 95, lessons: [{ title: "Phone or microphone — and Ünïcode", minutes: 95, outcomes: [] }] },
  ],
  totalMinutes: 165,
  finalExam: { questions: 20, passMarkPercent: 70, maxAttempts: 3, timeLimitMinutes: null },
  listed: true,
  version: "1796542633505-3",
  buyable: false,
  alsoIn: [],
  viewer: { signedIn: false, enrolled: false, interested: false, paidSeat: false },
  ...over,
});

describe("aboutDuration", () => {
  it("rounds to friendly lengths", () => {
    expect(aboutDuration(0)).toBeNull();
    expect(aboutDuration(42)).toBe("About 40 minutes");
    expect(aboutDuration(60)).toBe("About 1 hour");
    expect(aboutDuration(95)).toBe("About 1½ hours");
    expect(aboutDuration(240)).toBe("About 4 hours");
  });
});

describe("courseFacts", () => {
  it("short courses: format, duration, modules + exam, price, certificate, org contact", () => {
    const facts = courseFacts({ kind: "short_course", nqfLevel: null, priceCents: 45000, totalMinutes: 165, moduleCount: 2, hasFinalExam: true });
    expect(facts.map((f) => [f.label, f.value])).toEqual([
      ["Format", "Online, self-paced"],
      ["Duration", "About 3 hours"],
      ["Modules", "2 modules + final exam"],
      ["Price", "R450"],
      ["You'll receive", "Certificate of completion"],
      ["Questions?", `${ORG.email} · ${ORG.phones[0]}`],
    ]);
  });

  it("accredited programmes: NQF level, the price once set (never Free), never a GRIT certificate (2026-12-13)", () => {
    const facts = (priceCents: number | null, priceNote: string | null) =>
      courseFacts({ kind: "accredited", nqfLevel: 4, priceCents, priceNote, totalMinutes: 0, moduleCount: 1, hasFinalExam: false });
    expect(facts(null, null).map((f) => f.key)).toEqual(["format", "modules", "level", "questions"]);
    expect(facts(1_800_000, null).find((f) => f.key === "price")).toEqual({ key: "price", label: "Price", value: formatPrice(1_800_000) });
    expect(facts(1_800_000, "Bursaries available").find((f) => f.key === "price")).toEqual({
      key: "price",
      label: "Price",
      value: `From ${formatPrice(1_800_000)}`,
      note: "Bursaries available",
    });
    expect(facts(1_800_000, null).map((f) => f.key)).not.toContain("receive");
  });

  it("a short course never shows a price note", () => {
    const price = courseFacts({ kind: "short_course", nqfLevel: null, priceCents: 45000, priceNote: "Ignored", totalMinutes: 0, moduleCount: 1, hasFinalExam: false }).find((f) => f.key === "price");
    expect(price).toEqual({ key: "price", label: "Price", value: "R450" });
  });

  it("generates assessment text from the real rules", () => {
    expect(assessmentText(null)).toBeNull();
    const text = assessmentText({ questions: 20, passMarkPercent: 70, maxAttempts: 3, timeLimitMinutes: 45 })!;
    expect(text).toContain("20 multiple-choice questions, 45 minutes");
    expect(text).toContain("70% to pass");
    expect(text).toContain("not a QCTO-accredited qualification");
  });
});

describe("inlineSegs", () => {
  it("keeps bold and flattens other inline Markdown", () => {
    expect(inlineSegs("**Plan:** see [the guide](https://example.com) and `code`, *now*")).toEqual([
      { text: "Plan:", bold: true },
      { text: " see the guide and code, now", bold: false },
    ]);
  });
});

describe("renderSyllabusPdf", () => {
  it("renders an A4 portrait PDF with the course metadata", async () => {
    const bytes = await renderSyllabusPdf(course(), "https://lms.test.invalid/learn/courses/x");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
    const { width, height } = pdf.getPage(0).getSize();
    expect([Math.round(width), Math.round(height)]).toEqual([595, 842]);
    expect(pdf.getTitle()).toBe("Course syllabus: Podcasting Basics");
    expect(pdf.getAuthor()).toBe(ORG.legalName);
  });

  it("is deterministic for a course version (so it can be cached and sized)", async () => {
    const a = await renderSyllabusPdf(course(), "https://x.invalid/c");
    const b = await renderSyllabusPdf(course(), "https://x.invalid/c");
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  it("breaks long courses across pages", async () => {
    const lessons = Array.from({ length: 12 }, (_, i) => ({ title: `Lesson ${i + 1}`, minutes: 10, outcomes: [`Outcome ${i + 1} that is long enough to wrap onto a second line in the column.`] }));
    const big = course({ modules: Array.from({ length: 6 }, (_, i) => ({ number: i + 1, title: `Module ${i + 1}`, kind: "knowledge" as const, practicalTasks: 0, minutes: 120, lessons })) });
    const pdf = await PDFDocument.load(await renderSyllabusPdf(big, "https://x.invalid/c"));
    expect(pdf.getPageCount()).toBeGreaterThan(3);
  });

  it("renders accredited programmes and courses with no overview", async () => {
    const practical = { number: 3, title: "Record an episode", kind: "practical" as const, practicalTasks: 3, minutes: 0, lessons: [] };
    const modules = [...course().modules, practical];
    const bytes = await renderSyllabusPdf(course({ kind: "accredited", nqfLevel: 4, overview: null, finalExam: null, subtitle: null, modules }), "https://x.invalid/c");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  it("caches per course version", async () => {
    const c = course({ version: "1-1" });
    expect(await syllabusFor(c, "u")).toBe(await syllabusFor(c, "u"));
    expect(await syllabusFor(course({ version: "2-1" }), "u")).not.toBe(await syllabusFor(c, "u"));
  });

  it("formats sizes", () => {
    expect(fileSize(84_200)).toBe("84 KB");
    expect(fileSize(1_250_000)).toBe("1.3 MB");
  });
});
