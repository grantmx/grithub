import { COURSE_PAGE_KEYS, type CoursePageData, parseCoursePage } from "./coursePage";
import {
  type Finding,
  type ReviewNote,
  asString,
  asStringList,
  csvRecords,
  isTodo,
  parseYamlFile,
  sanitiseBody,
  scanPersonalData,
  sha256,
  splitFrontMatter,
  splitList,
} from "./text";
import { parseShortCourse } from "./parseShortCourse";

/**
 * Content package parser and validator (pure: no database, no file system,
 * NO logging). Input is the package as a map of relative path → text, so tests
 * can build synthetic packages in memory. Every problem is reported as a
 * finding; nothing is fixed silently.
 */

export type PackageFiles = Map<string, string>;

export type ModuleData = {
  ref: string; // "KM-02" (short courses: "M01")
  code: string; // "900219-000-00-KM-02" (short courses: "M01")
  title: string;
  /** Null for short-course modules (ADR-022). */
  credits: number | null;
  type: "knowledge" | "practical";
  sortOrder: number;
  built: boolean;
};

export type CourseKind = "accredited" | "short_course";

export type QualificationData = {
  kind: CourseKind;
  externalRef: string;
  /** QCTO only: null for short courses (ADR-022). */
  skillsProgrammeId: string | null;
  curriculumCode: string | null;
  title: string;
  /** Short courses: the card description from course.yaml (used when the course has none yet). */
  summary: string | null;
  saqaId: string | null;
  nqfLevel: number | null;
  credits: number | null;
  durationDays: number | null;
  fisaMaxHours: number | null;
  fisaPassMarkPercent: number | null;
  modules: ModuleData[];
  /** Fields written as TODO in the package (imported as empty). */
  todos: string[];
  /** Fields in the package that have no place in the LMS yet (not imported). */
  notStored: string[];
};

export type ComponentData = {
  ref: string;
  moduleRef: string;
  type: string;
  parentRef: string | null;
  weightPercent: number | null;
  text: string;
  subItems: string | null;
  sourceRef: string | null;
  sortOrder: number;
};

export type SectionData = {
  ref: string;
  moduleRef: string;
  file: string;
  title: string;
  sortOrder: number;
  estimatedMinutes: number | null;
  components: string[];
  outcomes: string[];
  sourceRefs: string[];
  /** Learner-facing Markdown (review comments removed). */
  body: string;
  audioScript: string | null;
  videoOutline: string | null;
  glossaryTerms: string[];
  added: ReviewNote[];
};

export type OptionData = { label: string; correct: boolean; pinned: number | null };

export type QuestionData = {
  ref: string;
  kind: "check" | "bank";
  /** "multi" only in a short course's final-exam bank. */
  type: "single" | "multi";
  sectionRef: string;
  componentRef: string;
  difficulty: string | null;
  cognitiveLevel: string | null;
  stem: string;
  options: OptionData[];
  explanation: string | null;
  sourceRef: string | null;
};

export type GlossaryData = { term: string; definition: string; firstSectionRef: string | null };

export type FlagTargetType = "qualification" | "module" | "section" | "question" | "practical_brief";
export type FlagData = {
  targetType: FlagTargetType;
  targetRef: string;
  source: "inline_comment" | "added_log";
  sourceRef: string;
  note: string;
};

export type BriefData = {
  ref: string;
  moduleRef: string;
  skillRef: string;
  file: string;
  components: string[];
  relatedSections: string[];
  title: string;
  instructions: string;
  variants: { label: string; title: string; instructions: string }[];
  criteria: { code: string; label: string; guidance: string }[];
  markingGuide: string;
  rubricRef: string | null;
  totalMarks: number | null;
  todos: string[];
};

export type TraceSets = { sections: Set<string>; checks: Set<string>; bank: Set<string>; briefs: Set<string> };
export type Traceability = Map<string, TraceSets>;

/** A short course's final exam (ADR-022): one rule per module bank, drawn in proportion. */
export type FinalExamData = {
  questions: number;
  passMarkPercent: number;
  maxAttempts: number;
  timeLimitMinutes: number | null;
  rules: { moduleRef: string; count: number }[];
};

export type ParsedPackage = {
  kind: CourseKind;
  hash: string;
  qualification: QualificationData;
  components: ComponentData[];
  /** Topic weights from module.yaml (the assessment blueprint weight). */
  topicWeights: Map<string, number>;
  sections: SectionData[];
  questions: QuestionData[];
  glossary: GlossaryData[];
  flags: FlagData[];
  briefs: BriefData[];
  /** traceability-matrix.csv as given (reference), or null if absent. */
  matrix: Traceability | null;
  /** Short courses only. */
  finalExam: FinalExamData | null;
  /** Course page: overview, cover image, price (ADR-023). */
  coursePage: CoursePageData;
  stats: { removedTitleHeadings: number };
};

const REQUIRED_ROOT = [
  "qualification.yaml",
  "curriculum-components.csv",
  "coverage-map.csv",
  "traceability-matrix.csv",
  "added-content-log.csv",
  "glossary.csv",
  "question-bank/section-checks.csv",
  "question-bank/assessment-bank.csv",
];
const REQUIRED_SECTION_FIELDS = ["title", "module", "section", "components", "estimated_minutes", "outcomes", "source_refs", "status", "audio_script"];
const QUESTION_COLUMNS = ["id", "section", "component", "difficulty", "cognitive_level", "stem", "option_a", "option_b", "option_c", "option_d", "option_e", "correct", "pinned_options", "explanation", "source_ref", "status"];
const LETTERS = ["a", "b", "c", "d", "e"] as const;
const DIFFICULTIES = new Set(["easy", "medium", "hard"]);
const COGNITIVE = new Set(["recall", "understand", "apply", "analyse", "evaluate", "create"]);
const MIN_BANK_PER_COMPONENT = 3;
const MIN_CHECK_POOL = 3;

const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
};
/** Fields that are stored as whole numbers: a decimal would fail the database insert. */
const whole = (v: number | null): boolean => v === null || Number.isInteger(v);
const moduleRefOf = (id: string): string | null => id.match(/\b((?:KM|PM)-\d{2})\b/)?.[1] ?? null;

export function packageHash(files: PackageFiles): string {
  const parts = [...files.keys()].sort().map((k) => `${k}\0${sha256(files.get(k)!)}`);
  return sha256(parts.join("\n"));
}

/**
 * `assets` names the binary files the reader kept (only a root cover image,
 * ADR-023); their bytes stay with the caller.
 */
export function parsePackage(files: PackageFiles, assets: ReadonlySet<string> = new Set()): { pkg: ParsedPackage | null; findings: Finding[] } {
  // Short-course packages (ADR-022) have course.yaml instead of qualification.yaml.
  if (files.has("course.yaml")) {
    if (files.has("qualification.yaml")) {
      return {
        pkg: null,
        findings: [{ level: "error", code: "package_type", where: "course.yaml", message: "The package has both course.yaml (short course) and qualification.yaml (QCTO programme). Keep one." }],
      };
    }
    return parseShortCourse(files, assets);
  }
  return parseQctoPackage(files, assets);
}

function parseQctoPackage(files: PackageFiles, assets: ReadonlySet<string>): { pkg: ParsedPackage | null; findings: Finding[] } {
  const findings: Finding[] = [];
  const add = (level: Finding["level"], code: string, where: string, message: string) => findings.push({ level, code, where, message });

  for (const f of REQUIRED_ROOT) if (!files.has(f)) add("error", "missing_file", f, "Required file is missing.");

  // Personal data, in every file.
  for (const [path, text] of files) findings.push(...scanPersonalData(path, text));

  // ---- Qualification -------------------------------------------------------
  const qy = files.has("qualification.yaml") ? parseYamlFile(files.get("qualification.yaml")!) : { data: null, error: "missing" };
  if (qy.error && files.has("qualification.yaml")) add("error", "yaml", "qualification.yaml", qy.error);
  const q = qy.data ?? {};
  const todos: string[] = [];
  const val = (key: string, v: unknown): unknown => {
    if (isTodo(v) || v === "TODO") {
      todos.push(key);
      return null;
    }
    return v;
  };
  const sdp = (q.sdp_confirmed ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(sdp)) if (isTodo(v)) todos.push(`sdp_confirmed.${k}`);
  const fisa = (q.fisa ?? {}) as Record<string, unknown>;
  const spId = asString(val("skills_programme_id", q.skills_programme_id));
  const curriculumCode = asString(val("curriculum_code", q.curriculum_code));
  const title = asString(q.name);
  const nqf = num(q.nqf_level);
  if (!spId) add("error", "qualification", "qualification.yaml", "skills_programme_id is required (it is the package's stable id).");
  if (!curriculumCode) add("error", "qualification", "qualification.yaml", "curriculum_code is required.");
  if (!title) add("error", "qualification", "qualification.yaml", "name is required.");
  if (nqf === null) add("error", "qualification", "qualification.yaml", "nqf_level is required.");
  else if (!whole(nqf)) add("error", "qualification", "qualification.yaml", `nqf_level ${nqf} must be a whole number.`);

  const modules: ModuleData[] = [];
  const comps = (q.components ?? {}) as Record<string, unknown>;
  for (const [type, list] of [["knowledge", comps.knowledge], ["practical", comps.practical]] as const) {
    for (const m of Array.isArray(list) ? list : []) {
      const rec = (m ?? {}) as Record<string, unknown>;
      const code = asString(rec.id);
      const ref = moduleRefOf(code);
      if (!ref) {
        add("error", "module", "qualification.yaml", `Module id "${code}" does not end in KM-nn or PM-nn.`);
        continue;
      }
      modules.push({ ref, code, title: asString(rec.title), credits: num(rec.credits) ?? 0, type, sortOrder: modules.length + 1, built: false });
    }
  }
  if (modules.length === 0) add("error", "module", "qualification.yaml", "No modules are listed under components.");
  for (const m of modules) if (m.credits === null || m.credits <= 0) add("error", "module", "qualification.yaml", `Module ${m.ref} needs positive credits.`);
  for (const m of modules) if (!whole(m.credits)) add("error", "module", "qualification.yaml", `Module ${m.ref} credits ${m.credits} must be a whole number.`);

  const known = new Set(["name", "type", "skills_programme_id", "curriculum_code", "saqa_id", "nqf_level", "credits", "duration_days", "components", "fisa", "sdp_confirmed", "status_of_this_file", ...COURSE_PAGE_KEYS, "price_rand"]);
  const notStored = Object.keys(q).filter((k) => !known.has(k));
  if (fisa.format) notStored.push("fisa.format");
  for (const k of Object.keys(sdp)) notStored.push(`sdp_confirmed.${k}`);

  const qualification: QualificationData = {
    kind: "accredited",
    externalRef: spId,
    skillsProgrammeId: spId,
    curriculumCode,
    title,
    summary: null,
    saqaId: (asString(val("saqa_id", q.saqa_id)) || null),
    nqfLevel: nqf ?? 0,
    credits: num(val("credits", q.credits)),
    durationDays: num(val("duration_days", q.duration_days)),
    fisaMaxHours: num(val("fisa.max_time_hours", fisa.max_time_hours)),
    fisaPassMarkPercent: num(val("fisa.pass_mark_percent", fisa.pass_mark_percent)),
    modules,
    todos,
    notStored,
  };
  for (const [field, v] of [["credits", qualification.credits], ["duration_days", qualification.durationDays], ["fisa.max_time_hours", qualification.fisaMaxHours], ["fisa.pass_mark_percent", qualification.fisaPassMarkPercent]] as const) {
    if (!whole(v)) add("error", "qualification", "qualification.yaml", `${field} ${v} must be a whole number.`);
  }
  for (const t of todos) add("info", "todo", "qualification.yaml", `${t} is TODO: imported as empty.`);

  // ---- Curriculum components -----------------------------------------------
  const components: ComponentData[] = [];
  const componentIds = new Set<string>();
  if (files.has("curriculum-components.csv")) {
    const { header, rows } = csvRecords(files.get("curriculum-components.csv")!);
    for (const col of ["component_id", "module", "type", "parent_topic", "weight_percent", "text"]) {
      if (!header.includes(col)) add("error", "csv_header", "curriculum-components.csv", `Missing column ${col}.`);
    }
    for (const r of rows) {
      const where = `curriculum-components.csv line ${r.line}`;
      if (r.extra.length) add("error", "csv_fields", where, `Row has ${r.extra.length} more field(s) than the header (quote values that contain commas).`);
      const ref = r.values.component_id ?? "";
      if (!ref) {
        add("error", "component", where, "component_id is empty.");
        continue;
      }
      if (componentIds.has(ref)) add("error", "duplicate_id", where, `Duplicate component id ${ref}.`);
      componentIds.add(ref);
      const w = r.values.weight_percent ? num(r.values.weight_percent) : null;
      if (r.values.weight_percent && (w === null || w < 0 || w > 100)) add("error", "component", where, `weight_percent "${r.values.weight_percent}" is not 0 to 100.`);
      else if (!whole(w)) add("error", "component", where, `weight_percent "${r.values.weight_percent}" must be a whole number.`);
      components.push({
        ref,
        moduleRef: r.values.module ?? "",
        type: r.values.type ?? "",
        parentRef: r.values.parent_topic || null,
        weightPercent: w,
        text: r.values.text ?? "",
        subItems: r.values.sub_items || null,
        sourceRef: r.values.source_ref || null,
        sortOrder: components.length + 1,
      });
    }
    for (const c of components) {
      if (c.parentRef && !componentIds.has(c.parentRef)) add("error", "unknown_component", `curriculum-components.csv ${c.ref}`, `Parent ${c.parentRef} is not a component.`);
      if (!modules.some((m) => m.ref === c.moduleRef)) add("error", "component", `curriculum-components.csv ${c.ref}`, `Module ${c.moduleRef} is not in qualification.yaml.`);
      if (!c.text) add("warning", "component", `curriculum-components.csv ${c.ref}`, "Component text is empty.");
    }
  }
  const checkComponent = (id: string, where: string) => {
    if (!componentIds.has(id)) add("error", "unknown_component", where, `Component ${id} is not in curriculum-components.csv.`);
  };

  // ---- Glossary ---------------------------------------------------------------
  const glossary: GlossaryData[] = [];
  const termKeys = new Set<string>();
  if (files.has("glossary.csv")) {
    const { rows } = csvRecords(files.get("glossary.csv")!);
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
      glossary.push({ term, definition: r.values.definition, firstSectionRef: r.values.first_section || null });
    }
  }

  // ---- Built modules and sections ------------------------------------------
  const sections: SectionData[] = [];
  const topicWeights = new Map<string, number>();
  const flags: FlagData[] = [];
  let removedTitleHeadings = 0;
  const moduleDirs = [...new Set([...files.keys()].filter((k) => /^modules\/[^/]+\/module\.yaml$/.test(k)).map((k) => k.split("/")[1]!))].sort();
  const sectionFileOwner = new Map<string, string>();
  for (const dir of moduleDirs) {
    const base = `modules/${dir}`;
    const my = parseYamlFile(files.get(`${base}/module.yaml`)!);
    if (!my.data) {
      add("error", "yaml", `${base}/module.yaml`, my.error ?? "invalid");
      continue;
    }
    const mref = asString(my.data.module);
    const mod = modules.find((m) => m.ref === mref);
    if (!mod) {
      add("error", "module", `${base}/module.yaml`, `Module ${mref || "(none)"} is not in qualification.yaml.`);
      continue;
    }
    mod.built = true;
    if (asString(my.data.code) && asString(my.data.code) !== mod.code) add("warning", "module", `${base}/module.yaml`, `code differs from qualification.yaml (${mod.code}).`);
    for (const t of Array.isArray(my.data.topics) ? my.data.topics : []) {
      const rec = (t ?? {}) as Record<string, unknown>;
      const id = asString(rec.id);
      const w = num(rec.weight_percent);
      checkComponent(id, `${base}/module.yaml topics`);
      if (w === null) add("error", "topic_weight", `${base}/module.yaml`, `Topic ${id} has no weight_percent.`);
      else if (!whole(w)) add("error", "topic_weight", `${base}/module.yaml`, `Topic ${id} weight_percent ${w} must be a whole number.`);
      else {
        topicWeights.set(id, w);
        const c = components.find((x) => x.ref === id);
        if (c && c.weightPercent !== null && c.weightPercent !== w) {
          add("warning", "topic_weight", `${base}/module.yaml`, `Topic ${id} weight ${w}% differs from curriculum-components.csv (${c.weightPercent}%). module.yaml is used as the blueprint weight.`);
        }
      }
    }
    const weightSum = [...topicWeights.entries()].filter(([k]) => k.startsWith(`${mref}-`)).reduce((s, [, w]) => s + w, 0);
    if (topicWeights.size && weightSum !== 100) add("warning", "topic_weight", `${base}/module.yaml`, `Topic weights for ${mref} add up to ${weightSum}%, not 100%.`);

    const listed = Array.isArray(my.data.sections) ? my.data.sections : [];
    const seenIds = new Set<string>();
    const listedFiles = new Set<string>();
    listed.forEach((s, i) => {
      const rec = (s ?? {}) as Record<string, unknown>;
      const ref = asString(rec.id);
      const file = `${base}/${asString(rec.file)}`;
      const where = `${base}/module.yaml ${ref || `section ${i + 1}`}`;
      if (!ref) return add("error", "section", where, "Section id is missing.");
      if (seenIds.has(ref)) add("error", "duplicate_id", where, `Duplicate section id ${ref}.`);
      seenIds.add(ref);
      listedFiles.add(file);
      const src = files.get(file);
      if (src === undefined) return add("error", "missing_section_file", where, `Listed file ${asString(rec.file)} does not exist.`);
      sectionFileOwner.set(file, ref);
      const fm = splitFrontMatter(src);
      if (!fm.data) return add("error", "front_matter", file, fm.error ?? "invalid front matter");
      for (const k of REQUIRED_SECTION_FIELDS) {
        const v = fm.data[k];
        if (v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && v.length === 0)) {
          add("error", "front_matter", file, `Required front matter field "${k}" is missing or empty.`);
        }
      }
      if (asString(fm.data.section) && asString(fm.data.section) !== ref) add("error", "section", file, `Front matter section ${asString(fm.data.section)} does not match module.yaml (${ref}).`);
      if (asString(fm.data.module) && asString(fm.data.module) !== mref) add("error", "section", file, `Front matter module ${asString(fm.data.module)} does not match ${mref}.`);
      const fmTitle = asString(fm.data.title);
      if (asString(rec.title) && fmTitle && asString(rec.title) !== fmTitle) add("warning", "section", file, "Title differs from module.yaml; the front matter title is used.");
      const minutes = num(fm.data.estimated_minutes);
      if (num(rec.estimated_minutes) !== null && minutes !== null && num(rec.estimated_minutes) !== minutes) add("warning", "section", file, "estimated_minutes differs from module.yaml; the front matter value is used.");
      if (minutes !== null && minutes <= 0) add("error", "section", file, "estimated_minutes must be positive.");
      else if (!whole(minutes)) add("error", "section", file, `estimated_minutes ${minutes} must be a whole number.`);
      if (asString(fm.data.status) && asString(fm.data.status) !== "draft") add("warning", "status", file, `Status "${asString(fm.data.status)}" in the package is ignored: everything imports as draft.`);
      const sectionComponents = asStringList(fm.data.components);
      for (const c of sectionComponents) checkComponent(c, file);
      const terms = asStringList(fm.data.glossary_terms);
      for (const t of terms) if (!termKeys.has(t.toLowerCase())) add("warning", "glossary", file, `Glossary term "${t}" is not in glossary.csv; it is not linked.`);
      const clean = sanitiseBody(fm.body, file, { title: fmTitle, firstLine: fm.bodyStartLine });
      findings.push(...clean.findings);
      if (clean.removedTitleHeading) removedTitleHeadings++;
      if (!clean.text.trim()) add("error", "section", file, "The section has no learner text.");
      for (const n of clean.added) flags.push({ targetType: "section", targetRef: ref, source: "inline_comment", sourceRef: `${file.slice(base.length + 1)} line ${n.line}`, note: n.note });
      const video = fm.data.video_outline;
      const videoOutline = Array.isArray(video) ? asStringList(video).map((l) => `- ${l}`).join("\n") : asString(video) || null;
      sections.push({
        ref,
        moduleRef: mref,
        file,
        title: fmTitle || asString(rec.title),
        sortOrder: i + 1,
        estimatedMinutes: minutes,
        components: sectionComponents,
        outcomes: asStringList(fm.data.outcomes),
        sourceRefs: asStringList(fm.data.source_refs),
        body: clean.text,
        audioScript: asString(fm.data.audio_script).trim() || null,
        videoOutline,
        glossaryTerms: terms,
        added: clean.added,
      });
    });
    for (const f of files.keys()) {
      if (f.startsWith(`${base}/sections/`) && f.endsWith(".md") && !listedFiles.has(f)) {
        add("error", "unlisted_section_file", f, "This section file is not listed in module.yaml.");
      }
    }
  }
  for (const m of modules) if (!m.built) add("info", "gap", m.ref, `Module ${m.ref} (${m.title}) has no content yet (not built).`);
  const sectionRefs = new Set(sections.map((s) => s.ref));
  for (const g of glossary) if (g.firstSectionRef && !sectionRefs.has(g.firstSectionRef)) add("warning", "glossary", `glossary.csv "${g.term}"`, `first_section ${g.firstSectionRef} is not an imported section.`);

  // ---- Questions -----------------------------------------------------------------
  const questions: QuestionData[] = [];
  const questionIds = new Set<string>();
  for (const [file, kind] of [["question-bank/section-checks.csv", "check"], ["question-bank/assessment-bank.csv", "bank"]] as const) {
    if (!files.has(file)) continue;
    const { header, rows } = csvRecords(files.get(file)!);
    for (const col of QUESTION_COLUMNS) if (!header.includes(col)) add("error", "csv_header", file, `Missing column ${col}.`);
    for (const r of rows) {
      const v = r.values;
      const id = v.id ?? "";
      const where = `${file} ${id || `line ${r.line}`}`;
      if (r.extra.length) add("error", "csv_fields", where, "Row has more fields than the header (quote values that contain commas).");
      if (!id) {
        add("error", "question", where, "id is empty.");
        continue;
      }
      if (questionIds.has(id)) add("error", "duplicate_id", where, `Duplicate question id ${id}.`);
      questionIds.add(id);
      const filled = LETTERS.map((l) => ({ l, text: v[`option_${l}`] ?? "" }));
      const lastFilled = Math.max(...filled.map((o, i) => (o.text ? i : -1)));
      const gaps = filled.slice(0, lastFilled + 1).filter((o) => !o.text);
      if (gaps.length) add("error", "options", where, `Option(s) ${gaps.map((g) => g.l).join(", ")} are empty but later options are filled.`);
      const opts = filled.filter((o) => o.text);
      if (opts.length < 3 || opts.length > 5) add("error", "options", where, `Needs 3 to 5 options (has ${opts.length}).`);
      const correct = (v.correct ?? "").trim().toLowerCase();
      if (!opts.some((o) => o.l === correct)) add("error", "correct", where, "The correct answer is not one of the filled options.");
      const pinnedLetters = splitList((v.pinned_options ?? "").toLowerCase());
      for (const p of pinnedLetters) if (!opts.some((o) => o.l === p)) add("error", "pinned", where, `Pinned option "${p}" is not a filled option.`);
      if (!v.stem) add("error", "question", where, "Stem is empty.");
      const difficulty = v.difficulty || null;
      const cognitive = v.cognitive_level || null;
      if (difficulty && !DIFFICULTIES.has(difficulty)) add("error", "question", where, `difficulty "${difficulty}" is not easy, medium or hard.`);
      if (cognitive && !COGNITIVE.has(cognitive)) add("error", "question", where, `cognitive_level "${cognitive}" is not recognised.`);
      if (v.status && v.status !== "draft") add("warning", "status", where, `Status "${v.status}" is ignored: questions import as draft.`);
      const sectionRef = v.section ?? "";
      const componentRef = v.component ?? "";
      checkComponent(componentRef, where);
      const section = sections.find((s) => s.ref === sectionRef);
      if (kind === "check") {
        if (!section) add("error", "question", where, `Section ${sectionRef || "(none)"} is not an imported section.`);
        else if (!section.components.includes(componentRef)) add("warning", "question", where, `Component ${componentRef} is not one of ${sectionRef}'s components.`);
      } else if (sectionRef && !section) add("warning", "question", where, `Section ${sectionRef} is not an imported section (the question is still imported by component).`);
      const options = opts.map((o, i) => ({
        label: o.text,
        correct: o.l === correct,
        pinned: pinnedLetters.includes(o.l) ? (i === opts.length - 1 ? -1 : i) : null,
      }));
      questions.push({
        ref: id,
        kind,
        type: "single",
        sectionRef,
        componentRef,
        difficulty,
        cognitiveLevel: cognitive,
        stem: v.stem ?? "",
        options,
        explanation: v.explanation || null,
        sourceRef: v.source_ref || null,
      });
    }
  }
  // Pool and bank sizes.
  for (const s of sections) {
    const n = questions.filter((x) => x.kind === "check" && x.sectionRef === s.ref).length;
    if (n === 0) add("error", "check_pool", s.ref, "Section has no section-check questions.");
    else if (n < MIN_CHECK_POOL) add("warning", "check_pool", s.ref, `Section has only ${n} section-check question(s) (minimum pool ${MIN_CHECK_POOL}).`);
  }
  const builtRefs = new Set(modules.filter((m) => m.built && m.type === "knowledge").map((m) => m.ref));
  const bankable = components.filter((c) => builtRefs.has(c.moduleRef) && c.type !== "topic");
  const bankCount = new Map<string, number>();
  for (const x of questions) if (x.kind === "bank") bankCount.set(x.componentRef, (bankCount.get(x.componentRef) ?? 0) + 1);
  const thin = bankable.filter((c) => (bankCount.get(c.ref) ?? 0) > 0 && (bankCount.get(c.ref) ?? 0) < MIN_BANK_PER_COMPONENT);
  const none = bankable.filter((c) => !bankCount.get(c.ref));
  if (thin.length) {
    const avg = questions.filter((x) => x.kind === "bank").length / Math.max(1, bankCount.size);
    add("warning", "bank_thin", "question-bank/assessment-bank.csv", `${thin.length} component(s) have fewer than ${MIN_BANK_PER_COMPONENT} assessment-bank questions (average ${avg.toFixed(1)} per covered component). This limits randomisation between papers.`);
  }
  for (const c of none) add("warning", "bank_none", c.ref, "No assessment-bank questions for this component.");

  // ---- Practical briefs and rubrics ----------------------------------------
  const briefs: BriefData[] = [];
  for (const file of [...files.keys()].filter((k) => /^practical\/briefs\/[^/]+\.md$/.test(k)).sort()) {
    const fm = splitFrontMatter(files.get(file)!);
    if (!fm.data) {
      add("error", "front_matter", file, fm.error ?? "invalid front matter");
      continue;
    }
    const d = fm.data;
    const ref = asString(d.brief_id);
    const moduleRef = asString(d.module);
    const briefTodos = Object.entries(d).filter(([, v]) => isTodo(v)).map(([k]) => k);
    for (const t of briefTodos) add("info", "todo", file, `${t} is TODO: not imported.`);
    if (!ref) add("error", "brief", file, "brief_id is required.");
    if (!modules.some((m) => m.ref === moduleRef && m.type === "practical")) add("error", "brief", file, `Module ${moduleRef} is not a practical module in qualification.yaml.`);
    const comps2 = asStringList(d.components);
    for (const c of comps2) checkComponent(c, file);
    const skill = asString(d.skill);
    checkComponent(skill, file);
    const related = asStringList(d.related_sections);
    for (const s of related) if (!sectionRefs.has(s)) add("warning", "brief", file, `Related section ${s} is not an imported section.`);
    const clean = sanitiseBody(fm.body, file, { title: asString(d.title), firstLine: fm.bodyStartLine });
    findings.push(...clean.findings);
    for (const n of clean.added) flags.push({ targetType: "practical_brief", targetRef: ref, source: "inline_comment", sourceRef: `${file} line ${n.line}`, note: n.note });
    // Split instructions and "## Variant X: Title" sections.
    const parts = clean.text.split(/^(?=## )/m);
    const variants: BriefData["variants"] = [];
    const general: string[] = [];
    for (const p of parts) {
      const m = p.match(/^## Variant ([A-Z])\s*[:–-]\s*(.*)\n/);
      if (m) variants.push({ label: m[1]!, title: m[2]!.trim(), instructions: p.slice(m[0].length).trim() });
      else general.push(p);
    }
    const declared = asStringList(d.variants);
    const got = variants.map((v) => v.label);
    if (declared.join() !== got.join()) add("error", "brief_variants", file, `Front matter lists variants [${declared.join(", ")}] but the body has [${got.join(", ")}].`);
    if (variants.length === 0) add("error", "brief_variants", file, "No '## Variant X: ...' sections found.");

    // Rubric.
    const rubricPath = asString(d.rubric);
    const rubricSrc = rubricPath ? files.get(rubricPath) : undefined;
    const criteria: BriefData["criteria"] = [];
    let markingGuide = "";
    let totalMarks: number | null = null;
    let rubricRef: string | null = null;
    if (!rubricSrc) add("error", "rubric", file, `Rubric ${rubricPath || "(not named)"} does not exist.`);
    else {
      const rf = splitFrontMatter(rubricSrc);
      if (!rf.data) add("error", "front_matter", rubricPath, rf.error ?? "invalid front matter");
      else {
        rubricRef = asString(rf.data.rubric_id) || null;
        if (asString(rf.data.brief) && asString(rf.data.brief) !== file) add("error", "rubric", rubricPath, `Rubric points at ${asString(rf.data.brief)}, not ${file}.`);
        const applies = asStringList(rf.data.applies_to_variants);
        if (applies.length && applies.join() !== got.join()) add("error", "rubric", rubricPath, `Rubric applies to [${applies.join(", ")}] but the brief has [${got.join(", ")}].`);
        for (const c of asStringList(rf.data.components)) checkComponent(c, rubricPath);
        totalMarks = num(rf.data.total_marks);
        for (const [k, v] of Object.entries(rf.data)) if (isTodo(v)) add("info", "todo", rubricPath, `${k} is TODO: not imported.`);
        const rclean = sanitiseBody(rf.body, rubricPath, { title: asString(rf.data.title), firstLine: rf.bodyStartLine });
        findings.push(...rclean.findings);
        for (const n of rclean.added) flags.push({ targetType: "practical_brief", targetRef: ref, source: "inline_comment", sourceRef: `${rubricPath} line ${n.line}`, note: n.note });
        markingGuide = rclean.text;
        const scoring = rclean.text.match(/^## Scoring\n([\s\S]*?)(?=^## |$(?![\s\S]))/m)?.[1] ?? "";
        const tableRows = scoring.split("\n").filter((l) => /^\|/.test(l.trim())).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
        const head = tableRows[0] ?? [];
        for (const row of tableRows.slice(2)) {
          if (row.length < 3) continue;
          const levels = head.slice(2).map((h, i) => `${h}: ${row[i + 2] ?? ""}`);
          criteria.push({ code: row[0]!, label: row[1]!, guidance: levels.join("\n") });
        }
        if (criteria.length === 0) add("error", "rubric", rubricPath, "No criteria found in the '## Scoring' table.");
        const maxLevel = Math.max(0, ...head.slice(2).map((h) => num(h) ?? 0));
        if (totalMarks !== null && criteria.length && maxLevel * criteria.length !== totalMarks) {
          add("warning", "rubric", rubricPath, `total_marks ${totalMarks} differs from ${criteria.length} criteria × ${maxLevel} marks.`);
        }
        if (maxLevel > 1) {
          // Decided 2026-12-03 (design.md §14): keep Met / Not yet met; the levels are guidance only.
          add("info", "rubric_model", rubricPath, `The rubric scores each criterion 0 to ${maxLevel}. Every level is kept as criterion guidance; the assessor records Met / Not yet met per criterion and Competent means every criterion is Met, so total_marks and pass_mark are not used.`);
        }
        const codes = new Set<string>();
        for (const c of criteria) {
          if (codes.has(c.code)) add("error", "duplicate_id", rubricPath, `Duplicate criterion ${c.code}.`);
          codes.add(c.code);
        }
      }
    }
    briefs.push({
      ref,
      moduleRef,
      skillRef: skill,
      file,
      components: comps2,
      relatedSections: related,
      title: asString(d.title).replace(/^Practical brief:\s*/i, "") || ref,
      instructions: general.join("").trim(),
      variants,
      criteria,
      markingGuide,
      rubricRef,
      totalMarks,
      todos: briefTodos,
    });
  }
  const rubricFiles = [...files.keys()].filter((k) => /^practical\/rubrics\/[^/]+\.md$/.test(k));
  for (const r of rubricFiles) {
    if (!briefs.some((b) => files.get(b.file)?.includes(r))) add("warning", "rubric", r, "No brief names this rubric; it is not imported.");
  }

  // ---- Added-content log → review flags ------------------------------------
  if (files.has("added-content-log.csv")) {
    const { rows } = csvRecords(files.get("added-content-log.csv")!);
    for (const r of rows) {
      const where = `added-content-log.csv line ${r.line}`;
      let note = r.values.added_content ?? "";
      if (r.extra.length) {
        // Unquoted commas split the text: rejoin it and say so.
        note = [note, r.values.status ?? "", ...r.extra.slice(0, -1)].filter((x) => x !== "").join(", ");
        add("warning", "csv_fields", where, `Row has ${r.extra.length} more field(s) than the header (unquoted commas in added_content). The text was rejoined; please quote it in the package.`);
      }
      const whereCell = r.values.where ?? "";
      const file = r.values.file ?? "";
      const targets: { type: FlagTargetType; ref: string }[] = [];
      const sectionMatch = whereCell.match(/\b((?:KM|PM)-\d{2})-S(\d{2})\b/);
      if (sectionMatch) {
        for (const m of whereCell.matchAll(/\bS(\d{2})\b|-S(\d{2})\b/g)) {
          const n = m[1] ?? m[2];
          const ref = `${sectionMatch[1]}-S${n}`;
          if (!targets.some((t) => t.ref === ref)) targets.push({ type: "section", ref });
        }
      } else if (/^all sections$/i.test(whereCell.trim())) {
        const dir = file.match(/^modules\/([^/]+)/)?.[1];
        const owner = sections.find((s) => dir && s.file.startsWith(`modules/${dir}/`));
        if (owner) targets.push({ type: "module", ref: owner.moduleRef });
      } else {
        const brief = briefs.find((b) => b.file.endsWith(whereCell.trim()) || b.file.endsWith(file.trim()) || b.ref === whereCell.trim());
        if (brief) targets.push({ type: "practical_brief", ref: brief.ref });
      }
      // Bank questions named in the text, e.g. "B101".
      const modForBank = sectionMatch?.[1] ?? targets.find((t) => t.type === "module")?.ref;
      if (modForBank) {
        for (const m of note.matchAll(/\bB(\d{3})\b/g)) {
          const qref = `${modForBank}-B${m[1]}`;
          if (questionIds.has(qref)) targets.push({ type: "question", ref: qref });
          else add("warning", "added_log", where, `Mentions ${qref}, which is not in the assessment bank.`);
        }
      }
      for (const t of targets) {
        if (t.type === "section" && !sectionRefs.has(t.ref)) {
          add("warning", "added_log", where, `Section ${t.ref} is not an imported section; no flag created.`);
          continue;
        }
        flags.push({ targetType: t.type, targetRef: t.ref, source: "added_log", sourceRef: where, note: note || "(no text)" });
      }
      if (targets.length === 0) add("warning", "added_log", where, `Could not tell what "${whereCell}" refers to; no flag created.`);
      else if (!sectionMatch || targets.length > 1 || targets[0]!.type !== "section") {
        add("info", "added_log", where, `"${whereCell}" was attached to ${targets.map((t) => `${t.type} ${t.ref}`).join(", ")}.`);
      }
    }
  }

  // ---- Traceability matrix (reference) --------------------------------------
  let matrix: Traceability | null = null;
  if (files.has("traceability-matrix.csv")) {
    matrix = new Map();
    const { rows } = csvRecords(files.get("traceability-matrix.csv")!);
    for (const r of rows) {
      const id = r.values.component ?? "";
      const where = `traceability-matrix.csv line ${r.line}`;
      if (r.extra.length) add("warning", "csv_fields", where, `Row has ${r.extra.length} more field(s) than the header (unquoted commas, probably in gaps).`);
      if (!id) continue;
      checkComponent(id, where);
      // Cells may carry notes in brackets, e.g. "PM-02-PS07-BRIEF (variants A, B, C)": ids only.
      const ids = (cell: string | undefined) => new Set(splitList((cell ?? "").replace(/\([^)]*\)/g, " ")));
      matrix.set(id, {
        sections: ids(r.values.sections),
        checks: ids(r.values.section_check_questions),
        bank: ids(r.values.assessment_bank_questions),
        briefs: ids(r.values.practical_briefs),
      });
    }
  }

  if (removedTitleHeadings) {
    add("info", "title_heading", "sections", `Removed the leading "# title" heading from ${removedTitleHeadings} file(s): the page already shows the title as its heading.`);
  }

  const page = parseCoursePage(files, assets, q, "qualification.yaml", { priced: false });
  findings.push(...page.findings);
  if (!spId || !curriculumCode || nqf === null) return { pkg: null, findings };
  return {
    pkg: {
      coursePage: page.data,
      kind: "accredited",
      hash: packageHash(files),
      qualification,
      components,
      topicWeights,
      sections,
      questions,
      glossary,
      flags,
      briefs,
      matrix,
      finalExam: null,
      stats: { removedTitleHeadings },
    },
    findings,
  };
}

// ---------------------------------------------------------------------------
// Traceability: recompute and diff
// ---------------------------------------------------------------------------

export type TraceInput = {
  components: { ref: string; parentRef: string | null }[];
  sections: { ref: string; components: string[] }[];
  questions: { ref: string; kind: "check" | "bank"; componentRef: string }[];
  briefs: { ref: string; components: string[]; skillRef: string }[];
};

/** Component → what covers it. A parent (topic, skill) also rolls up its children. */
export function computeTraceability(input: TraceInput): Traceability {
  const t: Traceability = new Map();
  const get = (ref: string) => {
    let s = t.get(ref);
    if (!s) t.set(ref, (s = { sections: new Set(), checks: new Set(), bank: new Set(), briefs: new Set() }));
    return s;
  };
  for (const c of input.components) get(c.ref);
  for (const s of input.sections) for (const c of s.components) get(c).sections.add(s.ref);
  for (const q of input.questions) get(q.componentRef)[q.kind === "check" ? "checks" : "bank"].add(q.ref);
  for (const b of input.briefs) for (const c of new Set([...b.components, b.skillRef])) get(c).briefs.add(b.ref);
  const children = new Map<string, string[]>();
  for (const c of input.components) if (c.parentRef) children.set(c.parentRef, [...(children.get(c.parentRef) ?? []), c.ref]);
  const rolled = (ref: string, seen = new Set<string>()): TraceSets => {
    const own = get(ref);
    if (seen.has(ref)) return own;
    seen.add(ref);
    for (const child of children.get(ref) ?? []) {
      const r = rolled(child, seen);
      for (const k of ["sections", "checks", "bank", "briefs"] as const) for (const v of r[k]) own[k].add(v);
    }
    return own;
  };
  for (const c of input.components) rolled(c.ref);
  return t;
}

export type TraceDiff = { component: string; column: keyof TraceSets; missingFromMatrix: string[]; extraInMatrix: string[] };

export function diffTraceability(computed: Traceability, matrix: Traceability): TraceDiff[] {
  const out: TraceDiff[] = [];
  const ids = new Set([...computed.keys(), ...matrix.keys()]);
  for (const id of [...ids].sort()) {
    const a = computed.get(id);
    const b = matrix.get(id);
    for (const col of ["sections", "checks", "bank", "briefs"] as const) {
      const ca = a?.[col] ?? new Set<string>();
      const cb = b?.[col] ?? new Set<string>();
      const missing = [...ca].filter((x) => !cb.has(x)).sort();
      const extra = [...cb].filter((x) => !ca.has(x)).sort();
      if (missing.length || extra.length) out.push({ component: id, column: col, missingFromMatrix: missing, extraInMatrix: extra });
    }
  }
  return out;
}

export function traceInputFromPackage(pkg: ParsedPackage): TraceInput {
  return {
    components: pkg.components,
    sections: pkg.sections,
    questions: pkg.questions,
    briefs: pkg.briefs,
  };
}
