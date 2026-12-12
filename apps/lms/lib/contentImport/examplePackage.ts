/**
 * Help for Staff → Import a course (design.md §14, 2026-12-05): an example
 * package (made up, safe to share), the package spec an LLM can follow, a
 * prompt to check a package before importing, and the folder tree.
 *
 * test/contentImport.test.ts checks that EXAMPLE_PACKAGE passes the importer's
 * check with no errors or warnings, so this stays in step with
 * lib/contentImport/parse.ts. Change both together.
 */

export const EXAMPLE_FOLDER = "SP-000000-spreadsheet-basics";

const QUESTION_HEADER =
  "id,section,component,difficulty,cognitive_level,stem,option_a,option_b,option_c,option_d,option_e,correct,pinned_options,explanation,source_ref,status";

/** One question row: [id, section, component, difficulty, level, stem, options a–e, correct, pinned, explanation, source]. */
type Q = [string, string, string, string, string, string, string, string, string, string, string, string, string, string, string];
const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const questionCsv = (rows: Q[]) =>
  `${QUESTION_HEADER}\n${rows.map((r) => [...r, "draft"].map(cell).join(",")).join("\n")}\n`;

const section1 = `---
title: "What a spreadsheet is"
module: KM-01
section: KM-01-S01
components:
  - KM-01-KT01-KT0101
estimated_minutes: 10
outcomes:
  - "Describe rows, columns and cells."
  - "Find a cell by its address."
source_refs:
  - "Curriculum document p.4, KT0101"
status: draft
audio_script: |
  A spreadsheet is a grid. Rows run across and are numbered. Columns run
  down and have letters. Where a row and a column meet is a cell, and its
  address is the column letter followed by the row number, like B3.
video_outline:
  - "Open an empty spreadsheet and point out rows, columns and a cell."
  - "Click B3 and show its address in the name box."
glossary_terms:
  - cell
  - cell address
---

## Rows, columns and cells

A **spreadsheet** is a grid. Rows run across and are numbered 1, 2, 3.
Columns run down and are lettered A, B, C.

Where a row and a column meet is a **cell**. Its address is the column
letter and then the row number: the cell in column B, row 3 is **B3**.

<!-- ADDED - needs subject-matter check: the name-box tip below is not in the curriculum document. -->

Tip: the box above column A shows the address of the cell you clicked.
`;

const section2 = `---
title: "Your first formula"
module: KM-01
section: KM-01-S02
components:
  - KM-01-KT01-KT0102
estimated_minutes: 12
outcomes:
  - "Write a formula that adds two cells."
source_refs:
  - "Curriculum document p.5, KT0102"
status: draft
audio_script: "A formula starts with an equals sign. To add two cells, type =A1+B1 and press Enter."
glossary_terms:
  - formula
---

## Formulas start with =

A **formula** works something out. It always starts with \`=\`.

\`\`\`
=A1+B1
\`\`\`

This adds the numbers in A1 and B1. Change either number and the answer
updates by itself.
`;

const brief = `---
title: "Practical brief: Build a simple budget"
brief_id: PM-01-PS01-BRIEF
module: PM-01
skill: PM-01-PS01
components:
  - PM-01-PS01-PA0101
related_sections: [KM-01-S01, KM-01-S02]
variants: [A, B]
rubric: practical/rubrics/pm-01-ps01-budget.md
status: draft
---

## What you will do

Build a one-month budget in a spreadsheet: list items in column A, amounts
in column B, and a total at the bottom with a formula.

## What to hand in

Your spreadsheet file, or a link to it.

## Variant A: A household budget

Use rent, food, transport and airtime as your items.

## Variant B: A small shop's budget

Use stock, rent, electricity and wages as your items.
`;

const rubric = `---
title: "Marking rubric: Build a simple budget"
rubric_id: PM-01-PS01-RUBRIC
brief: practical/briefs/pm-01-ps01-budget.md
module: PM-01
applies_to_variants: [A, B]
components:
  - PM-01-PS01-PA0101
status: draft
---

## Scoring

| # | Criterion | Met | Not yet met |
|---|---|---|---|
| 1 | Items and amounts are in separate columns (PA0101) | Every item has an amount next to it | Items and amounts are mixed up |
| 2 | The total uses a formula (PA0101) | The total updates when an amount changes | The total is typed in by hand |

## Expected results

Variant A totals the four household items; Variant B totals the four shop
items. The total cell contains a formula such as =SUM(B2:B5).
`;

const SECTION_CHECKS: Q[] = [
  ["KM-01-S01-Q01", "KM-01-S01", "KM-01-KT01-KT0101", "easy", "recall", "What is the address of the cell in column C, row 2?", "C2", "2C", "R2C3", "", "", "a", "", "Column letter first, then row number.", "p.4"],
  ["KM-01-S01-Q02", "KM-01-S01", "KM-01-KT01-KT0101", "easy", "recall", "Which way do rows run?", "Across", "Down", "Diagonally", "", "", "a", "", "Rows run across and are numbered.", "p.4"],
  ["KM-01-S01-Q03", "KM-01-S01", "KM-01-KT01-KT0101", "easy", "understand", "What is a cell?", "A row", "Where a row and a column meet", "A whole column", "", "", "b", "", "A cell is where a row and a column meet.", "p.4"],
  ["KM-01-S02-Q01", "KM-01-S02", "KM-01-KT01-KT0102", "easy", "recall", "What does every formula start with?", "=", "+", "#", "", "", "a", "", "Formulas start with an equals sign.", "p.5"],
  ["KM-01-S02-Q02", "KM-01-S02", "KM-01-KT01-KT0102", "medium", "apply", "Which formula adds A1 and B1?", "A1+B1", "=A1+B1", "=A1 B1", "", "", "b", "", "It needs the = and the + sign.", "p.5"],
  ["KM-01-S02-Q03", "KM-01-S02", "KM-01-KT01-KT0102", "medium", "understand", "You change A1. What happens to =A1+B1?", "Nothing", "It shows an error", "It updates by itself", "", "", "c", "", "Formulas recalculate when their cells change.", "p.5"],
];

const ASSESSMENT_BANK: Q[] = [
  ["KM-01-B001", "KM-01-S01", "KM-01-KT01-KT0101", "easy", "recall", "Columns are labelled with…", "Letters", "Numbers", "Colours", "", "", "a", "", "Columns have letters; rows have numbers.", "p.4"],
  ["KM-01-B002", "KM-01-S01", "KM-01-KT01-KT0101", "medium", "apply", "Which cell is in the fourth column and the first row?", "D1", "A4", "1D", "", "", "a", "", "D is the fourth letter; row 1.", "p.4"],
  ["KM-01-B003", "KM-01-S01", "KM-01-KT01-KT0101", "medium", "understand", "Which of these is a valid cell address?", "B12", "12B", "BB", "None of the above", "", "a", "d", "B12 is column B, row 12.", "p.4"],
  ["KM-01-B004", "KM-01-S02", "KM-01-KT01-KT0102", "easy", "recall", "What do you press after typing a formula?", "Enter", "Delete", "Escape", "", "", "a", "", "Enter puts the formula in the cell.", "p.5"],
  ["KM-01-B005", "KM-01-S02", "KM-01-KT01-KT0102", "medium", "apply", "A1 is 4 and B1 is 6. What does =A1+B1 show?", "46", "10", "A1+B1", "", "", "b", "", "4 + 6 = 10.", "p.5"],
  ["KM-01-B006", "KM-01-S02", "KM-01-KT01-KT0102", "hard", "analyse", "=A1+B1 shows 10. You change B1 to 1. What does it show?", "10", "5", "11", "", "", "b", "", "4 + 1 = 5: the formula recalculates.", "p.5"],
];

/** The example package: path (inside the package folder) → file text. */
export const EXAMPLE_PACKAGE: Record<string, string> = {
  "qualification.yaml": `name: "Spreadsheet Basics"
type: "Skills Programme (example)"
skills_programme_id: "SP-000000"
curriculum_code: "000000-000-00-00"
saqa_id: TODO
nqf_level: 3
credits: 8
duration_days: 10
components:
  knowledge:
    - {id: "000000-000-00-KM-01", title: "Spreadsheet concepts", credits: 4}
  practical:
    - {id: "000000-000-00-PM-01", title: "Use a spreadsheet", credits: 4}
fisa:
  max_time_hours: 2
  pass_mark_percent: 70
`,
  "curriculum-components.csv": `component_id,module,type,parent_topic,weight_percent,text,sub_items,source_ref
KM-01-KT01,KM-01,topic,,100,Spreadsheet basics,,p.4
KM-01-KT01-KT0101,KM-01,topic_element,KM-01-KT01,,"Rows, columns and cells",,p.4
KM-01-KT01-KT0102,KM-01,topic_element,KM-01-KT01,,Simple formulas,,p.5
PM-01-PS01,PM-01,topic,,100,Build a simple spreadsheet,,p.8
PM-01-PS01-PA0101,PM-01,practical_activity,PM-01-PS01,,Enter data and a total formula,,p.8
`,
  "coverage-map.csv": `component_id,module,topic,curriculum_text,learner_guide,coverage,facilitator_guide,notes
KM-01-KT01-KT0101,KM-01,KM-01-KT01,"Rows, columns and cells",Section 1,full,,
KM-01-KT01-KT0102,KM-01,KM-01-KT01,Simple formulas,Section 2,full,,
`,
  "traceability-matrix.csv": `component,module,type,sections,section_check_questions,assessment_bank_questions,practical_briefs,gaps
KM-01-KT01,KM-01,topic,KM-01-S01 KM-01-S02,KM-01-S01-Q01 KM-01-S01-Q02 KM-01-S01-Q03 KM-01-S02-Q01 KM-01-S02-Q02 KM-01-S02-Q03,KM-01-B001 KM-01-B002 KM-01-B003 KM-01-B004 KM-01-B005 KM-01-B006,,
KM-01-KT01-KT0101,KM-01,topic_element,KM-01-S01,KM-01-S01-Q01 KM-01-S01-Q02 KM-01-S01-Q03,KM-01-B001 KM-01-B002 KM-01-B003,,
KM-01-KT01-KT0102,KM-01,topic_element,KM-01-S02,KM-01-S02-Q01 KM-01-S02-Q02 KM-01-S02-Q03,KM-01-B004 KM-01-B005 KM-01-B006,,
PM-01-PS01,PM-01,topic,,,,PM-01-PS01-BRIEF,
PM-01-PS01-PA0101,PM-01,practical_activity,,,,PM-01-PS01-BRIEF,
`,
  "added-content-log.csv": `where,file,added_content,status
KM-01-S01,modules/01-spreadsheet-concepts/sections/01-what-a-spreadsheet-is.md,"Tip about the name box, not in the curriculum document.",open
`,
  "glossary.csv": `term,definition,first_section,status
cell,"The box where a row and a column meet.",KM-01-S01,draft
cell address,"A cell's column letter and row number, such as B3.",KM-01-S01,draft
formula,"A calculation in a cell, starting with =.",KM-01-S02,draft
`,
  "modules/01-spreadsheet-concepts/module.yaml": `module: KM-01
code: "000000-000-00-KM-01"
title: "Spreadsheet concepts"
type: knowledge
topics:
  - {id: KM-01-KT01, title: "Spreadsheet basics", weight_percent: 100}
sections:
  - {id: KM-01-S01, file: "sections/01-what-a-spreadsheet-is.md", title: "What a spreadsheet is", estimated_minutes: 10}
  - {id: KM-01-S02, file: "sections/02-your-first-formula.md", title: "Your first formula", estimated_minutes: 12}
`,
  "modules/01-spreadsheet-concepts/sections/01-what-a-spreadsheet-is.md": section1,
  "modules/01-spreadsheet-concepts/sections/02-your-first-formula.md": section2,
  "question-bank/section-checks.csv": questionCsv(SECTION_CHECKS),
  "question-bank/assessment-bank.csv": questionCsv(ASSESSMENT_BANK),
  "practical/briefs/pm-01-ps01-budget.md": brief,
  "practical/rubrics/pm-01-ps01-budget.md": rubric,
};

/** The folder tree, with what each file is for. */
export const EXAMPLE_TREE = `${EXAMPLE_FOLDER}/
├─ qualification.yaml          Course: name, SP id, curriculum code, NQF, credits, modules, FISA, cover
├─ overview.md                 Optional: the course page overview (Markdown)
├─ cover.webp                  Optional: the course card / page image (or cover.jpg, cover.png)
├─ curriculum-components.csv   Every topic, topic element and practical activity (with weights)
├─ coverage-map.csv            Where each component is covered (reference; header required)
├─ traceability-matrix.csv     Component → sections, questions, briefs (checked against the content)
├─ added-content-log.csv       Content added beyond the source documents (becomes review notes)
├─ glossary.csv                Terms and definitions, linked from sections
├─ modules/                    One folder per BUILT module (modules not built yet are left out)
│  └─ 01-spreadsheet-concepts/
│     ├─ module.yaml           Module id, topics with weights, the section list (id → file)
│     └─ sections/
│        ├─ 01-what-a-spreadsheet-is.md   Front matter + learner text (Markdown)
│        └─ 02-your-first-formula.md
├─ question-bank/
│  ├─ section-checks.csv       3+ questions per section (one is drawn after the section)
│  └─ assessment-bank.csv      3+ questions per topic element (papers draw from these)
└─ practical/
   ├─ briefs/pm-01-ps01-budget.md    Instructions + "## Variant A: …" sections
   └─ rubrics/pm-01-ps01-budget.md   "## Scoring" table (criteria) + "## Expected results" (staff only)
`;

/** The package format, written for an LLM to follow when generating a course. */
export const PACKAGE_SPEC = `# GRIT Hub LMS course package format

Produce one folder named SP-<skills programme id>-<short-name>/ containing UTF-8 text files only (.md, .csv, .yaml), plus an optional cover image (cover.webp, cover.jpg or cover.png) at the root. No other images, binaries or hidden files. No personal data: no real names, email addresses (use @example.com), phone numbers or ID numbers. Use South African English.

## Ids
- Modules: KM-01, KM-02 … (knowledge) and PM-01 … (practical). Full module codes in qualification.yaml end in -KM-nn or -PM-nn.
- Curriculum components: KM-01-KT01 (topic), KM-01-KT01-KT0101 (topic element), PM-01-PS01 (practical skill), PM-01-PS01-PA0101 (practical activity). Every component referenced anywhere must be listed in curriculum-components.csv.
- Sections: KM-01-S01, KM-01-S02 … Section-check questions: KM-01-S01-Q01 … Assessment-bank questions: KM-01-B001 … Briefs: PM-01-PS01-BRIEF.
- Ids are stable: re-importing a package updates items with the same id. Never reuse an id for different content.

## Required files (in the package root)
qualification.yaml, curriculum-components.csv, coverage-map.csv, traceability-matrix.csv, added-content-log.csv, glossary.csv, question-bank/section-checks.csv, question-bank/assessment-bank.csv.

## qualification.yaml
Required: name, skills_programme_id, curriculum_code, nqf_level, components.knowledge and/or components.practical (each module: {id, title, credits > 0}). Optional: saqa_id, credits, duration_days, fisa.max_time_hours, fisa.pass_mark_percent. Unknown values may be written as TODO (they import as empty and are listed).
Course page (optional):
- subtitle: one line under the title on the course page and syllabus, at most 120 characters.
- coding_partner: true for a coding programme (HTML, CSS, JavaScript): its sections get Fundisa's coding panel (chat and code editor), opened from the narration orb, so every section needs an audio_script. Leave it out for other programmes.
- cover_image: cover.webp, cover.jpg or cover.png at the package root, up to 4 MB, any shape (it is cropped to 16:9). cover_alt (required with cover_image): a short description of the image for people who can't see it.
QCTO programmes are never priced: do not add price_rand.

## overview.md (optional)
Markdown, same rules as section bodies, no front matter, at most 20 000 characters. Shown on the course page: who the programme is for, what they'll learn and what they need. Start with "##" headings.

## curriculum-components.csv
Columns: component_id,module,type,parent_topic,weight_percent,text,sub_items,source_ref
type is topic, topic_element or practical_activity. parent_topic must be another component. weight_percent 0–100 (topics). The module must be in qualification.yaml.

## modules/<nn-name>/module.yaml (one folder per built module)
module (e.g. KM-01), code, title, type (knowledge|practical), topics: [{id, title, weight_percent}] adding up to 100, sections: [{id, file: "sections/<file>.md", title, estimated_minutes}]. Every listed file must exist and every file in sections/ must be listed.

## Section files (Markdown with YAML front matter)
Required front matter: title, module, section (must match module.yaml), components (list), estimated_minutes (> 0), outcomes (list), source_refs (list), status: draft, audio_script (the narration text). Optional: video_outline (list), glossary_terms (list; each must be in glossary.csv).
Body rules: Markdown only. No raw HTML outside code blocks except <br>, <kbd>, <sub>, <sup>. Images need alt text and an https:// or / address (no embedded data). Code goes in fenced code blocks. Content you add beyond the source documents is marked with <!-- ADDED - <why it needs checking> --> and logged in added-content-log.csv. No other HTML comments.

## Question CSVs (section-checks.csv and assessment-bank.csv)
Columns: id,section,component,difficulty,cognitive_level,stem,option_a,option_b,option_c,option_d,option_e,correct,pinned_options,explanation,source_ref,status
- 3 to 5 options, filled from a with no gaps. correct is the letter of a filled option.
- difficulty: easy|medium|hard. cognitive_level: recall|understand|apply|analyse|evaluate|create.
- pinned_options: letters that keep their position (e.g. d for "All of the above"); otherwise options are shuffled.
- Quote any value containing a comma: "like, this".
- Section checks: at least 3 per section, component must be one of that section's components.
- Assessment bank: at least 3 per topic element of each built knowledge module.

## glossary.csv
Columns: term,definition,first_section,status. Terms unique (ignoring case).

## added-content-log.csv
Columns: where,file,added_content,status. where is a section, question or brief id.

## traceability-matrix.csv
Columns: component,module,type,sections,section_check_questions,assessment_bank_questions,practical_briefs,gaps. Ids space-separated. One row per topic element, plus one per topic listing everything its elements list, plus one per practical skill and activity listing the briefs that cover it. It must match the content: the importer recomputes it and reports differences.

## Practical briefs: practical/briefs/<name>.md
Front matter: title, brief_id, module (a practical module), skill, components, related_sections, variants (e.g. [A, B]), rubric (path to the rubric file), status: draft.
Body: general instructions, then one "## Variant A: <title>" section per variant (labels must match variants).

## Rubrics: practical/rubrics/<name>.md
Front matter: title, rubric_id, brief (path to the brief), module, applies_to_variants (same as the brief), components, status: draft.
Body: a "## Scoring" Markdown table "| # | Criterion | Met | Not yet met |" with one row per criterion (unique #), then "## Expected results" (staff-only marking guide). Criteria are marked Met / Not yet met.

## What the LMS does with it
Everything imports as a draft. An assessor and then a different moderator approve each lesson, question and brief before learners see it.
`;

/** Paste into Claude together with a package to check it before importing. */
export const CHECK_PROMPT = `You are checking a course content package for the GRIT Hub LMS before it is imported. The package format is described below. Check the attached package against it and report problems; do not rewrite the package unless I ask.

Report, in this order:
1. Errors that will stop the import, grouped by file, with the exact file and line or row:
   - a required file is missing (qualification.yaml, curriculum-components.csv, coverage-map.csv, traceability-matrix.csv, added-content-log.csv, glossary.csv, question-bank/section-checks.csv, question-bank/assessment-bank.csv);
   - a required field is missing (qualification name, skills_programme_id, curriculum_code, nqf_level, modules with credits; section front matter title, module, section, components, estimated_minutes, outcomes, source_refs, status, audio_script);
   - an id is referenced but not defined (components, sections, glossary terms, modules) or defined twice;
   - a section file is listed in module.yaml but missing, or exists but is not listed;
   - a question has fewer than 3 or more than 5 options, gaps between options, a correct letter that is not a filled option, a pinned option that is not filled, or an unknown difficulty or cognitive_level;
   - a CSV row has more fields than its header (an unquoted comma);
   - a brief's variants don't match its "## Variant X:" sections, its rubric is missing, or the rubric has no "## Scoring" table;
   - raw HTML outside code blocks (other than <br>, <kbd>, <sub>, <sup>), images without alt text or with embedded data, unclosed HTML comments;
   - anything that looks like personal data (email addresses other than @example.com, phone numbers, ID numbers).
2. Gaps: sections with fewer than 3 section-check questions; topic elements of built knowledge modules with fewer than 3 assessment-bank questions; topic weights in a module that don't add up to 100; glossary terms used but not defined.
3. Consistency: traceability-matrix.csv rows that don't match what the sections, questions and briefs actually cover; added content (<!-- ADDED --> comments) missing from added-content-log.csv.
4. Quality notes (not blocking): unclear stems, more than one defensible answer, explanations that don't explain, outcomes the section text doesn't teach.

End with a one-line verdict: "Ready to import", or "Fix N errors first".

${PACKAGE_SPEC}`;
