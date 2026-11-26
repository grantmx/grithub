import type { PackageFiles } from "@/lib/contentImport/parse";

/**
 * A small synthetic content package (all fake): one built knowledge module
 * (KM-01, two sections) and one practical module (PM-01, not built, with a
 * brief and rubric). Tests change single files to create failing cases.
 */

const q = (id: string, section: string, component: string, stem: string, correct = "a", extra: Partial<Record<string, string>> = {}) => {
  const row: Record<string, string> = {
    id,
    section,
    component,
    difficulty: "easy",
    cognitive_level: "recall",
    stem,
    option_a: `Right answer for ${id}`,
    option_b: `Wrong answer one for ${id}`,
    option_c: `Wrong answer two for ${id}`,
    option_d: "",
    option_e: "",
    correct,
    pinned_options: "",
    explanation: `SECRET-EXPLANATION-${id}`,
    source_ref: "Fake source p.1",
    status: "draft",
    ...extra,
  };
  return row;
};

const COLS = ["id", "section", "component", "difficulty", "cognitive_level", "stem", "option_a", "option_b", "option_c", "option_d", "option_e", "correct", "pinned_options", "explanation", "source_ref", "status"];
const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const questionCsv = (rows: Record<string, string>[]) => [COLS.join(","), ...rows.map((r) => COLS.map((c) => csvCell(r[c] ?? "")).join(","))].join("\n") + "\n";

export const checkRows = () => [
  q("KM-01-S01-Q01", "KM-01-S01", "KM-01-KT01-KT0101", "Fake check stem one?"),
  q("KM-01-S01-Q02", "KM-01-S01", "KM-01-KT01-KT0101", "Fake check stem two?", "b"),
  q("KM-01-S01-Q03", "KM-01-S01", "KM-01-KT01-KT0102", "Fake check stem three?", "c"),
  q("KM-01-S02-Q01", "KM-01-S02", "KM-01-KT01-KT0103", "Fake check stem four?"),
  q("KM-01-S02-Q02", "KM-01-S02", "KM-01-KT01-KT0103", "Fake check stem five?"),
  q("KM-01-S02-Q03", "KM-01-S02", "KM-01-KT01-KT0103", "Fake check stem six?"),
];
export const bankRows = () => [
  q("KM-01-B001", "KM-01-S01", "KM-01-KT01-KT0101", "Fake bank stem one?"),
  q("KM-01-B002", "KM-01-S01", "KM-01-KT01-KT0102", "Fake bank stem two?", "b", { option_d: "All of the above", pinned_options: "d" }),
];

export const section1 = `---
title: "Fake section one"
module: KM-01
section: KM-01-S01
components:
  - KM-01-KT01-KT0101
  - KM-01-KT01-KT0102
estimated_minutes: 5
outcomes:
  - "Explain fake things."
source_refs:
  - "Fake curriculum p.1"
status: draft
audio_script: |
  This is a fake audio script.
video_outline:
  - "Show a fake thing."
glossary_terms:
  - fake term
---

# Fake section one

Some learner text about fake things.

<!-- ADDED - needs subject-matter check: the fake example below. -->

\`\`\`html
<script>
  console.log("code is fine inside a fence");
</script>
\`\`\`

More text.
`;

export const section2 = `---
title: "Fake section two"
module: KM-01
section: KM-01-S02
components:
  - KM-01-KT01-KT0103
estimated_minutes: 4
outcomes:
  - "Use fake things."
source_refs:
  - "Fake curriculum p.2"
status: draft
audio_script: "Short fake audio."
---

# Fake section two

Learner text for section two.
`;

const brief = `---
title: "Practical brief: Fake task"
brief_id: PM-01-PS01-BRIEF
module: PM-01
skill: PM-01-PS01
components:
  - PM-01-PS01-PA0101
related_sections: [KM-01-S01]
variants: [A, B]
rubric: practical/rubrics/pm-01-ps01.md
suggested_time: TODO
status: draft
---

# Practical brief: Fake task

## What you will do

Do a fake task.

<!-- ADDED - needs subject-matter check: the fake environment. -->

## Variant A: A fake shop

Fake shop instructions.

## Variant B: A fake taxi

Fake taxi instructions.
`;

const rubric = `---
title: "Marking rubric: Fake task"
rubric_id: PM-01-PS01-RUBRIC
brief: practical/briefs/pm-01-ps01.md
module: PM-01
applies_to_variants: [A, B]
components:
  - PM-01-PS01-PA0101
total_marks: 8
pass_mark: TODO
status: draft
---

# Marking rubric: Fake task

## Scoring

| # | Criterion | 4 | 3 | 2 | 1 | 0 |
|---|---|---|---|---|---|---|
| 1 | Fake criterion one (PA0101) | All | Most | Some | One | None |
| 2 | Fake criterion two (IAC0101) | Runs | Minor | Fixes | Errors | No |

## Expected results

SECRET-EXPECTED-RESULT: 42
`;

export function syntheticPackage(): PackageFiles {
  return new Map<string, string>([
    [
      "qualification.yaml",
      `name: "Fake Programme"
skills_programme_id: "SP-000001"
curriculum_code: "000000-000-00-00"
saqa_id: TODO
nqf_level: 4
credits: 12
duration_days: 20
components:
  knowledge:
    - {id: "000000-000-00-KM-01", title: "Fake knowledge", credits: 6}
  practical:
    - {id: "000000-000-00-PM-01", title: "Fake practical", credits: 6}
fisa:
  max_time_hours: 2
  pass_mark_percent: 75
sdp_confirmed:
  sdp_name: TODO
`,
    ],
    [
      "curriculum-components.csv",
      `component_id,module,type,parent_topic,weight_percent,text,sub_items,source_ref
KM-01-KT01,KM-01,topic,,100,Fake topic,,p.1
KM-01-KT01-KT0101,KM-01,topic_element,KM-01-KT01,,Element one,,p.1
KM-01-KT01-KT0102,KM-01,topic_element,KM-01-KT01,,Element two,,p.1
KM-01-KT01-KT0103,KM-01,topic_element,KM-01-KT01,,Element three,,p.1
PM-01-PS01,PM-01,topic,,100,Fake skill,,p.2
PM-01-PS01-PA0101,PM-01,practical_activity,PM-01-PS01,,Fake activity,,p.2
`,
    ],
    ["coverage-map.csv", "component_id,module,topic,curriculum_text,learner_guide,coverage,facilitator_guide,notes\n"],
    [
      "traceability-matrix.csv",
      `component,module,type,sections,section_check_questions,assessment_bank_questions,practical_briefs,gaps
KM-01-KT01-KT0101,KM-01,topic_element,KM-01-S01,KM-01-S01-Q01 KM-01-S01-Q02,KM-01-B001,,
KM-01-KT01-KT0102,KM-01,topic_element,KM-01-S01,KM-01-S01-Q03,KM-01-B002,,
`,
    ],
    [
      "added-content-log.csv",
      `where,file,added_content,status
KM-01-S02,modules/01-fake/sections/02-two.md,"A fake added paragraph.",open
`,
    ],
    ["glossary.csv", `term,definition,first_section,status\nfake term,"A fake definition.",KM-01-S01,draft\n`],
    ["review-report.md", "# Review (fake)\n"],
    ["phase1-inventory-report.md", "# Inventory (fake)\n"],
    [
      "modules/01-fake/module.yaml",
      `module: KM-01
code: "000000-000-00-KM-01"
title: "Fake knowledge"
type: knowledge
topics:
  - {id: KM-01-KT01, title: "Fake topic", weight_percent: 100}
sections:
  - {id: KM-01-S01, file: "sections/01-one.md", title: "Fake section one", estimated_minutes: 5}
  - {id: KM-01-S02, file: "sections/02-two.md", title: "Fake section two", estimated_minutes: 4}
`,
    ],
    ["modules/01-fake/sections/01-one.md", section1],
    ["modules/01-fake/sections/02-two.md", section2],
    ["question-bank/section-checks.csv", questionCsv(checkRows())],
    ["question-bank/assessment-bank.csv", questionCsv(bankRows())],
    ["practical/briefs/pm-01-ps01.md", brief],
    ["practical/rubrics/pm-01-ps01.md", rubric],
  ]);
}
