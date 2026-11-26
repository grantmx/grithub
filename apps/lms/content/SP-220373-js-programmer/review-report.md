# Review report: KM-02 Principles of Programming with JavaScript

Status: **draft.** Nothing in this build is final. Every section, question, brief and rubric has status `draft`. Questions must be approved by an assessor and then a moderator before use.

## 1. What has been built, and what has not

| Item | State |
|---|---|
| Curriculum components (all modules) | Done: 500 components, verbatim from the curriculum PDF |
| KM-02 sections | Done: 41 sections, all 93 topic elements covered |
| KM-02 section-check questions | Done: 208 questions (5 or 6 per section) |
| KM-02 assessment bank | Done: 121 questions, tagged per component, in proportion to the criterion weights |
| KM-02 audio scripts | Done: one in-depth summary per section (41) |
| KM-02 video outlines | Done for the 7 sections where they help (04, 22, 26, 27, 34, 35, 37) |
| PM-02 practical briefs | **Only PM-02-PS07 (Use operators)**, with 3 variants and a rubric. PS01-PS06 and PS08 are not written |
| KM-01, KM-03, PM-01, PM-03, PM-04 | **Not built** |
| Glossary | 152 terms with definitions, all from KM-02 |

## 2. Gaps in the source documents

- **Else if and switch** (KM-02-KT0910, KT0911) are in the curriculum but are not taught anywhere in the learner or facilitator guides. Sections 16 and 18 are written entirely as ADDED content.
- **Thin elements** in the learner guide (a heading and a sentence): KT0102, KT0105, KT0106, KT0303, KT0308, KT0309, KT0502, KT0507, KT0513. These were expanded and marked ADDED.
- **Practical modules** have no task instructions, evidence requirements or rubrics in any source.
- **No source** gives a pass mark for the module practicals, a suggested time, or where they are completed.

## 3. Ambiguities and conflicts between documents

1. **KM-03 topics:** the facilitator guide replaces curriculum topics with Events, Async and Modules. The formative guide invents a fourth module.
2. **Pass marks:** 75% for the FISA in the SP document, 70% in the assessor guide, summative memo and learner assessment guide.
3. **FISA:** the SP document describes a supervised practical of up to 6 hours. The learner assessment guide describes a multi-page web application with a presentation. The summative document has a separate 50-mark project.
4. **SAQA ID:** four documents label the curriculum code 900219-000-00-00 as a SAQA ID. No real SAQA ID is given.
5. **Module codes:** the learner and facilitator guides head the first module 900210-000-00-KM-00, while the curriculum says 900219-000-00-KM-01.
6. **Curriculum copy-paste errors:** PM-01 IAC0202 names PyCharm. PM-04 refers to Python and a Work Experience Module. PM-03-PS07 has an empty AK0702. PM-01-PS02 says "download and install JavaScript".
7. **Overlapping curriculum elements:** default parameters (KT0307 and KT1101), function expressions (KT0302 and KT0310), and break and continue (loops and conditionals). Each is taught once and tagged to one section.
8. **SP document dates:** the last date for enrolment (2028) is later than the end date (2027).
9. **SDLC stages:** the answer key lists different stages from the curriculum.
10. **Answer key:** calls `const` "immutable". It prevents reassignment, but the contents of an array or object can still change (section 20 explains this).

## 4. Things added (need subject-matter check)

Every non-sourced item is marked `ADDED - needs subject-matter check` inline in the file, and the full list (66 entries) is in `added-content-log.csv`. In summary:
- Two whole sections (16 and 18) and the questions that depend on them.
- Definitions and explanations beyond the guide's one-line entries, such as hoisting, closures, shadowing, `this`, NaN, and the default sort order of numbers.
- Operators not named in the curriculum: `++`, `--`, `+=`, `-=`, `*=`, `/=`, `!=`, `!==`, and the precedence table.
- Context and advice: rand examples, South African province names, "use === by default", "use const by default".
- All code examples are original illustrations (none are copied from the guides or third-party sources).

## 5. Questions for the subject-matter expert

1. KM-02-KT0706 "Integer to float and vice versa": JavaScript has one Number type. Is the section 11 wording acceptable?
2. KM-02-KT0604 and KT0605: the curriculum's primitive / composite / trivial classification is non-standard (Symbol and BigInt are not classified). Is the course wording acceptable?
3. KM-02-KT1102 "by reference": section 37 follows the curriculum and adds that JavaScript passes a copy of the reference. Is this right for NQF 4?
4. Should `else if` and `switch` stay as ADDED content, or be replaced by approved material?
5. PM-02-PS07: are the interpretations of PA0705 (compare objects), PA0706 (relation between two entities) and PA0707 ("with one key difference") correct?
6. Is it acceptable that the module teaches topics in a different order from the curriculum (approved by GRIT Hub at Gate 2)?

## 6. Sections that depend on images or media

- **No section depends on an image or on media.** Every section works as text alone.
- The only image in any source document is the GRIT Hub logo banner, which is not used.
- Video outlines (7 sections) need recordings or animations if GRIT Hub wants to produce them. The audio scripts are spoken summaries and not transcripts of the section text.

## 7. Quality checks done

- All 144 code blocks in the sections were run in Node.js. Where a line carries a result in a comment, the output matches.
- The 167 questions that show code and ask for its output were run automatically and compared with the marked answer. Five mismatches were format differences only (for example "Hello! twice"), and all five were checked by hand.
- Every question has exactly one correct option, 3-5 options, no "all of the above" or "none of the above", and no negative stems. The correct option's length is not out of line with the distractors.
- The remaining 162 questions are conceptual. They have **not** been machine-checked and need human review.
- Not checked: browser behaviour of the HTML examples (events and script tags), and reading level. The reading level was written for Grade 9-10 but not measured.

## 8. Open items for GRIT Hub

- Pass mark for the module practicals (and which of 70% or 75% applies to the FISA).
- Suggested time and delivery for the practicals (assessment day or online).
- SAQA ID, and the SDP-confirmed fields in `qualification.yaml`.
- Assessor and moderator approval of all questions, and of the PM-02-PS07 rubric.
- Decision on whether to continue with PM-02 briefs PS01-PS06 and PS08, then KM-01, KM-03 and the remaining practical modules.
