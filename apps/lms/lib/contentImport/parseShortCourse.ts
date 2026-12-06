import type {
  ComponentData,
  FinalExamData,
  FlagData,
  GlossaryData,
  ModuleData,
  OptionData,
  PackageFiles,
  ParsedPackage,
  QuestionData,
  SectionData,
} from "./parse";
import {
  type Finding,
  asString,
  asStringList,
  csvRecords,
  parseYamlFile,
  sanitiseBody,
  scanPersonalData,
  sha256,
  splitFrontMatter,
  splitList,
} from "./text";
import { COURSE_PAGE_KEYS, OVERVIEW_FILE, parseCoursePage } from "./coursePage";

/**
 * Short-course package parser (non-accredited courses, ADR-022;
 * docs/lms/content-import.md "Short-course packages"). Pure: no database, no
 * file system, no logging. It returns the same ParsedPackage as the QCTO
 * parser so one writer imports both:
 *
 * - one internal curriculum component per module (ref = module id), so the
 *   shared tables keep their required component references;
 * - lesson checks become section-check questions, final-exam questions become
 *   one bank per module, and the final exam draws from each bank in proportion;
 * - question ids are stored as "<course id>/<question id>", because question
 *   ids are matched across the whole tenant and M01-L01-Q01 repeats between
 *   short courses.
 */

export const SHORT_COURSE_DEFAULTS = { passMarkPercent: 70, maxAttempts: 3 } as const;

const COURSE_ID = /^SC-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MODULE_ID = /^M\d{2}$/;
const LETTERS = ["a", "b", "c", "d", "e"] as const;
const CHECK_COLUMNS = ["id", "lesson", "stem", "option_a", "option_b", "option_c", "option_d", "option_e", "correct", "pinned_options", "explanation"];
const EXAM_COLUMNS = ["id", "module", "type", "stem", "option_a", "option_b", "option_c", "option_d", "option_e", "correct", "pinned_options", "explanation"];
const REQUIRED = ["course.yaml", "questions/lesson-checks.csv", "questions/final-exam.csv"];
/** Files an LLM may add next to the package; never imported. */
const IGNORED = new Set(["PACKAGE-SPEC.md", "README.md"]);
const MIN_CHECK_POOL = 3;

const int = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isInteger(n) ? n : null;
};

/**
 * Split a paper of `total` questions across module banks in proportion to
 * their size (largest remainder), never more than a bank holds. Banks with no
 * questions get no rule. Assumes the banks hold at least `total` in all.
 */
export function allocateExam(total: number, banks: { moduleRef: string; size: number }[]): { moduleRef: string; count: number }[] {
  const usable = banks.filter((b) => b.size > 0);
  const sum = usable.reduce((s, b) => s + b.size, 0);
  if (sum === 0 || total <= 0) return [];
  const want = Math.min(total, sum);
  const shares = usable.map((b, i) => {
    const exact = (want * b.size) / sum;
    return { i, moduleRef: b.moduleRef, size: b.size, count: Math.min(b.size, Math.floor(exact)), rest: exact - Math.floor(exact) };
  });
  let left = want - shares.reduce((s, x) => s + x.count, 0);
  // Largest remainder first, then bank order; skip full banks.
  const order = [...shares].sort((a, b) => b.rest - a.rest || a.i - b.i);
  while (left > 0) {
    let gave = false;
    for (const x of order) {
      if (left === 0) break;
      if (x.count < x.size) {
        x.count += 1;
        left -= 1;
        gave = true;
      }
    }
    if (!gave) break;
  }
  return shares.filter((x) => x.count > 0).map((x) => ({ moduleRef: x.moduleRef, count: x.count }));
}

export function parseShortCourse(files: PackageFiles, assets: ReadonlySet<string> = new Set()): { pkg: ParsedPackage | null; findings: Finding[] } {
  const findings: Finding[] = [];
  const add = (level: Finding["level"], code: string, where: string, message: string) => findings.push({ level, code, where, message });

  for (const f of REQUIRED) if (!files.has(f)) add("error", "missing_file", f, "Required file is missing.");
  for (const [path, text] of files) findings.push(...scanPersonalData(path, text));

  // ---- course.yaml ------------------------------------------------------------
  const cy = files.has("course.yaml") ? parseYamlFile(files.get("course.yaml")!) : { data: null };
  if (files.has("course.yaml") && !cy.data) add("error", "yaml", "course.yaml", cy.error ?? "invalid");
  const c = cy.data ?? {};
  const courseId = asString(c.id).trim();
  const title = asString(c.title).trim();
  const summary = asString(c.summary).trim() || null;
  if (!courseId) add("error", "course", "course.yaml", "id is required (the package's stable id, e.g. SC-podcasting-basics).");
  else if (!COURSE_ID.test(courseId)) add("error", "course", "course.yaml", `id "${courseId}" must be SC- followed by lowercase words joined with hyphens, e.g. SC-podcasting-basics.`);
  if (!title) add("error", "course", "course.yaml", "title is required.");
  if (summary && summary.length > 300) add("error", "course", "course.yaml", `summary is ${summary.length} characters; the most is 300.`);
  const known = new Set(["id", "title", "summary", "final_exam", ...COURSE_PAGE_KEYS, "price_rand"]);
  for (const k of Object.keys(c)) if (!known.has(k)) add("warning", "not_stored", "course.yaml", `"${k}" is not part of the short-course format; it is ignored.`);

  const fe = (c.final_exam ?? null) as Record<string, unknown> | null;
  if (!fe || typeof fe !== "object") add("error", "final_exam", "course.yaml", "final_exam is required, with at least questions (the paper size).");
  const paperSize = int(fe?.questions);
  const passMark = fe?.pass_mark_percent === undefined || fe?.pass_mark_percent === null ? SHORT_COURSE_DEFAULTS.passMarkPercent : int(fe.pass_mark_percent);
  const maxAttempts = fe?.max_attempts === undefined || fe?.max_attempts === null ? SHORT_COURSE_DEFAULTS.maxAttempts : int(fe.max_attempts);
  const timeLimit = fe?.time_limit_minutes === undefined || fe?.time_limit_minutes === null ? null : int(fe.time_limit_minutes);
  if (fe) {
    if (paperSize === null || paperSize < 1 || paperSize > 200) add("error", "final_exam", "course.yaml", "final_exam.questions must be a whole number from 1 to 200.");
    if (passMark === null || passMark < 0 || passMark > 100) add("error", "final_exam", "course.yaml", "final_exam.pass_mark_percent must be 0 to 100.");
    if (maxAttempts === null || maxAttempts < 1 || maxAttempts > 10) add("error", "final_exam", "course.yaml", "final_exam.max_attempts must be 1 to 10.");
    if (fe.time_limit_minutes !== undefined && fe.time_limit_minutes !== null && (timeLimit === null || timeLimit < 1 || timeLimit > 600)) {
      add("error", "final_exam", "course.yaml", "final_exam.time_limit_minutes must be 1 to 600, or left out for no limit.");
    }
    for (const k of Object.keys(fe)) {
      if (!["questions", "pass_mark_percent", "max_attempts", "time_limit_minutes"].includes(k)) add("warning", "not_stored", "course.yaml", `final_exam.${k} is not part of the format; it is ignored.`);
    }
  }

  // ---- Glossary (optional) ------------------------------------------------------
  const glossary: GlossaryData[] = [];
  const termKeys = new Set<string>();
  if (files.has("glossary.csv")) {
    const { header, rows } = csvRecords(files.get("glossary.csv")!);
    for (const col of ["term", "definition"]) if (!header.includes(col)) add("error", "csv_header", "glossary.csv", `Missing column ${col}.`);
    for (const r of rows) {
      const where = `glossary.csv line ${r.line}`;
      if (r.extra.length) add("error", "csv_fields", where, "Row has more fields than the header (quote values that contain commas).");
      const term = r.values.term ?? "";
      if (!term || !r.values.definition) {
        add("error", "glossary", where, "Term and definition are required.");
        continue;
      }
      if (termKeys.has(term.toLowerCase())) add("error", "duplicate_id", where, `Duplicate glossary term "${term}".`);
      termKeys.add(term.toLowerCase());
      glossary.push({ term, definition: r.values.definition, firstSectionRef: r.values.first_lesson || null });
    }
  }

  // ---- Modules and lessons ------------------------------------------------------
  const modules: ModuleData[] = [];
  const sections: SectionData[] = [];
  const flags: FlagData[] = [];
  const used = new Set<string>(["course.yaml", "glossary.csv", OVERVIEW_FILE, ...REQUIRED]);
  let removedTitleHeadings = 0;
  const moduleDirs = [...new Set([...files.keys()].filter((k) => /^modules\/[^/]+\/module\.yaml$/.test(k)).map((k) => k.split("/")[1]!))].sort();
  if (moduleDirs.length === 0) add("error", "module", "modules/", "No modules: add modules/<nn-name>/module.yaml for each module.");
  for (const dir of moduleDirs) {
    const base = `modules/${dir}`;
    used.add(`${base}/module.yaml`);
    const my = parseYamlFile(files.get(`${base}/module.yaml`)!);
    if (!my.data) {
      add("error", "yaml", `${base}/module.yaml`, my.error ?? "invalid");
      continue;
    }
    const mref = asString(my.data.id).trim();
    const mtitle = asString(my.data.title).trim();
    if (!MODULE_ID.test(mref)) {
      add("error", "module", `${base}/module.yaml`, `id "${mref || "(none)"}" must be M followed by two digits, e.g. M01.`);
      continue;
    }
    if (modules.some((m) => m.ref === mref)) add("error", "duplicate_id", `${base}/module.yaml`, `Module id ${mref} is used twice.`);
    if (!mtitle) add("error", "module", `${base}/module.yaml`, "title is required.");
    modules.push({ ref: mref, code: mref, title: mtitle, credits: null, type: "knowledge", sortOrder: modules.length + 1, built: true });

    const lessons = Array.isArray(my.data.lessons) ? asStringList(my.data.lessons) : [];
    if (lessons.length === 0) add("error", "module", `${base}/module.yaml`, "lessons: list the lesson files in order.");
    const listed = new Set<string>();
    lessons.forEach((name, i) => {
      const file = `${base}/${name}`;
      listed.add(file);
      used.add(file);
      const src = files.get(file);
      if (src === undefined) return add("error", "missing_section_file", `${base}/module.yaml`, `Listed lesson ${name} does not exist.`);
      const fm = splitFrontMatter(src);
      if (!fm.data) return add("error", "front_matter", file, fm.error ?? "invalid front matter");
      const ref = asString(fm.data.id).trim();
      const ltitle = asString(fm.data.title).trim();
      const minutes = int(fm.data.estimated_minutes);
      if (!new RegExp(`^${mref}-L\\d{2}$`).test(ref)) return add("error", "section", file, `id "${ref || "(none)"}" must be ${mref}-L followed by two digits, e.g. ${mref}-L01.`);
      if (sections.some((s) => s.ref === ref)) add("error", "duplicate_id", file, `Lesson id ${ref} is used twice.`);
      if (!ltitle) add("error", "front_matter", file, "title is required.");
      if (minutes === null || minutes <= 0) add("error", "front_matter", file, "estimated_minutes is required and must be a positive whole number.");
      if (fm.data.status !== undefined && asString(fm.data.status) !== "draft") add("warning", "status", file, `Status "${asString(fm.data.status)}" is ignored: everything imports as draft.`);
      const terms = asStringList(fm.data.glossary_terms);
      for (const t of terms) if (!termKeys.has(t.toLowerCase())) add("warning", "glossary", file, `Glossary term "${t}" is not in glossary.csv; it is not linked.`);
      const clean = sanitiseBody(fm.body, file, { title: ltitle, firstLine: fm.bodyStartLine });
      findings.push(...clean.findings);
      if (clean.removedTitleHeading) removedTitleHeadings++;
      if (!clean.text.trim()) add("error", "section", file, "The lesson has no learner text.");
      for (const n of clean.added) flags.push({ targetType: "section", targetRef: ref, source: "inline_comment", sourceRef: `${file} line ${n.line}`, note: n.note });
      const video = fm.data.video_outline;
      sections.push({
        ref,
        moduleRef: mref,
        file,
        title: ltitle,
        sortOrder: i + 1,
        estimatedMinutes: minutes,
        components: [mref],
        outcomes: asStringList(fm.data.outcomes),
        sourceRefs: [],
        body: clean.text,
        audioScript: asString(fm.data.audio_script).trim() || null,
        videoOutline: Array.isArray(video) ? asStringList(video).map((l) => `- ${l}`).join("\n") : asString(video) || null,
        glossaryTerms: terms,
        added: clean.added,
      });
    });
    for (const f of files.keys()) {
      if (f.startsWith(`${base}/`) && f.endsWith(".md") && !listed.has(f)) add("error", "unlisted_section_file", f, "This lesson file is not listed in module.yaml.");
    }
  }
  const sectionRefs = new Set(sections.map((s) => s.ref));
  const moduleRefs = new Set(modules.map((m) => m.ref));
  for (const g of glossary) if (g.firstSectionRef && !sectionRefs.has(g.firstSectionRef)) add("warning", "glossary", `glossary.csv "${g.term}"`, `first_lesson ${g.firstSectionRef} is not a lesson in this package.`);

  // ---- Questions -------------------------------------------------------------------
  const questions: QuestionData[] = [];
  const ids = new Set<string>();
  const readOptions = (v: Record<string, string>, where: string, multiAllowed: boolean, type: "single" | "multi"): OptionData[] => {
    const filled = LETTERS.map((l) => ({ l, text: v[`option_${l}`] ?? "" }));
    const lastFilled = Math.max(...filled.map((o, i) => (o.text ? i : -1)));
    const gaps = filled.slice(0, lastFilled + 1).filter((o) => !o.text);
    if (gaps.length) add("error", "options", where, `Option(s) ${gaps.map((g) => g.l).join(", ")} are empty but later options are filled.`);
    const opts = filled.filter((o) => o.text);
    if (opts.length < 3 || opts.length > 5) add("error", "options", where, `Needs 3 to 5 options (has ${opts.length}).`);
    const correct = splitList((v.correct ?? "").toLowerCase());
    if (correct.length === 0) add("error", "correct", where, "correct is empty.");
    for (const l of correct) if (!opts.some((o) => o.l === l)) add("error", "correct", where, `Correct answer "${l}" is not a filled option.`);
    if (type === "single" && correct.length > 1) {
      add("error", "correct", where, multiAllowed ? 'Several correct answers: set type to "multi".' : "Lesson checks have exactly one correct answer.");
    }
    if (type === "multi" && correct.length < 2) add("error", "correct", where, 'A "multi" question needs at least two correct answers; otherwise use "single".');
    if (type === "multi" && correct.length === opts.length) add("error", "correct", where, "Every option is correct; at least one must be wrong.");
    const pinned = splitList((v.pinned_options ?? "").toLowerCase());
    for (const p of pinned) if (!opts.some((o) => o.l === p)) add("error", "pinned", where, `Pinned option "${p}" is not a filled option.`);
    if (!v.stem) add("error", "question", where, "Stem is empty.");
    return opts.map((o, i) => ({ label: o.text, correct: correct.includes(o.l), pinned: pinned.includes(o.l) ? (i === opts.length - 1 ? -1 : i) : null }));
  };
  const readCsv = (file: string, columns: string[], each: (v: Record<string, string>, id: string, where: string) => void) => {
    if (!files.has(file)) return;
    const { header, rows } = csvRecords(files.get(file)!);
    for (const col of columns) if (!header.includes(col)) add("error", "csv_header", file, `Missing column ${col}.`);
    for (const r of rows) {
      const id = (r.values.id ?? "").trim();
      const where = `${file} ${id || `line ${r.line}`}`;
      if (r.extra.length) add("error", "csv_fields", where, "Row has more fields than the header (quote values that contain commas).");
      if (!id) {
        add("error", "question", where, "id is empty.");
        continue;
      }
      if (ids.has(id)) add("error", "duplicate_id", where, `Duplicate question id ${id}.`);
      ids.add(id);
      each(r.values, id, where);
    }
  };
  const qref = (id: string) => `${courseId}/${id}`;

  readCsv("questions/lesson-checks.csv", CHECK_COLUMNS, (v, id, where) => {
    const lesson = (v.lesson ?? "").trim();
    if (!sectionRefs.has(lesson)) return add("error", "question", where, `Lesson ${lesson || "(none)"} is not a lesson in this package.`);
    if (!new RegExp(`^${lesson}-Q\\d{2}$`).test(id)) add("error", "question", where, `id must be ${lesson}-Q followed by two digits.`);
    const options = readOptions(v, where, false, "single");
    const s = sections.find((x) => x.ref === lesson)!;
    questions.push({ ref: qref(id), kind: "check", type: "single", sectionRef: lesson, componentRef: s.moduleRef, difficulty: null, cognitiveLevel: null, stem: v.stem ?? "", options, explanation: v.explanation || null, sourceRef: null });
  });
  readCsv("questions/final-exam.csv", EXAM_COLUMNS, (v, id, where) => {
    const mod = (v.module ?? "").trim();
    if (!moduleRefs.has(mod)) return add("error", "question", where, `Module ${mod || "(none)"} is not a module in this package.`);
    if (!new RegExp(`^${mod}-E\\d{3}$`).test(id)) add("error", "question", where, `id must be ${mod}-E followed by three digits.`);
    const type = (v.type ?? "").trim().toLowerCase();
    if (type !== "single" && type !== "multi") return add("error", "question", where, `type "${v.type ?? ""}" must be single or multi (short courses are multiple choice only).`);
    const options = readOptions(v, where, true, type);
    questions.push({ ref: qref(id), kind: "bank", type, sectionRef: "", componentRef: mod, difficulty: null, cognitiveLevel: null, stem: v.stem ?? "", options, explanation: v.explanation || null, sourceRef: null });
  });

  for (const s of sections) {
    const n = questions.filter((x) => x.kind === "check" && x.sectionRef === s.ref).length;
    if (n === 0) add("error", "check_pool", s.ref, "Lesson has no lesson-check questions.");
    else if (n < MIN_CHECK_POOL) add("warning", "check_pool", s.ref, `Lesson has only ${n} lesson-check question(s); ${MIN_CHECK_POOL} or more give a different question on each try.`);
  }

  // ---- Final exam -----------------------------------------------------------------------
  const banks = modules.map((m) => ({ moduleRef: m.ref, size: questions.filter((x) => x.kind === "bank" && x.componentRef === m.ref).length }));
  const bankTotal = banks.reduce((s, b) => s + b.size, 0);
  for (const b of banks) if (b.size === 0) add("warning", "bank_none", b.moduleRef, `Module ${b.moduleRef} has no final-exam questions, so the exam doesn't cover it.`);
  let finalExam: FinalExamData | null = null;
  if (paperSize !== null && paperSize >= 1) {
    if (bankTotal < paperSize) add("error", "exam_bank", "questions/final-exam.csv", `The final exam has ${paperSize} questions but the bank holds ${bankTotal}.`);
    else {
      if (bankTotal < paperSize * 2) add("warning", "exam_bank", "questions/final-exam.csv", `The bank holds ${bankTotal} questions for a ${paperSize}-question paper; with fewer than ${paperSize * 2}, retakes repeat questions.`);
      finalExam = {
        questions: paperSize,
        passMarkPercent: passMark ?? SHORT_COURSE_DEFAULTS.passMarkPercent,
        maxAttempts: maxAttempts ?? SHORT_COURSE_DEFAULTS.maxAttempts,
        timeLimitMinutes: timeLimit,
        rules: allocateExam(paperSize, banks),
      };
    }
  }

  for (const f of files.keys()) {
    if (used.has(f)) continue;
    if (IGNORED.has(f)) add("info", "skipped_file", f, "Not imported (reference only).");
    else add("warning", "unused_file", f, "Not part of the short-course format; it is not imported.");
  }
  if (removedTitleHeadings) add("info", "title_heading", "lessons", `Removed the leading "# title" heading from ${removedTitleHeadings} file(s): the page already shows the title as its heading.`);

  const page = parseCoursePage(files, assets, c, "course.yaml", { priced: true });
  findings.push(...page.findings);
  if (!courseId || !COURSE_ID.test(courseId) || !title) return { pkg: null, findings };
  const components: ComponentData[] = modules.map((m, i) => ({
    ref: m.ref,
    moduleRef: m.ref,
    type: "module",
    parentRef: null,
    weightPercent: null,
    text: m.title,
    subItems: null,
    sourceRef: null,
    sortOrder: i + 1,
  }));
  const hash = sha256([...files.keys()].sort().map((k) => `${k}\0${sha256(files.get(k)!)}`).join("\n"));
  return {
    pkg: {
      kind: "short_course",
      hash,
      coursePage: page.data,
      qualification: {
        kind: "short_course",
        externalRef: courseId,
        skillsProgrammeId: null,
        curriculumCode: null,
        title,
        summary,
        saqaId: null,
        nqfLevel: null,
        credits: null,
        durationDays: null,
        fisaMaxHours: null,
        fisaPassMarkPercent: null,
        modules,
        todos: [],
        notStored: [],
      },
      components,
      topicWeights: new Map(),
      sections,
      questions,
      glossary,
      flags,
      briefs: [],
      matrix: null,
      finalExam,
      stats: { removedTitleHeadings },
    },
    findings,
  };
}
