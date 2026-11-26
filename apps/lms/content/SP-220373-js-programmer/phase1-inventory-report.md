# Phase 1: Inventory and curriculum map

Status: **draft, awaiting approval** (Gate 1)
Programme: JavaScript Programmer, Skills Programme SP-220373, NQF 4, 60 credits (curriculum code 900219-000-00-00)
Starting module: KM-02 Principles of Programming with JavaScript (with PM-02 as its practical)

## 1. Files received and how each is used

| File | What it is | Used for |
|---|---|---|
| SPCurrJavaScriptProgrammer460.pdf (42 pp) | QCTO curriculum document | **Authority.** Source of every component |
| SP_Doc_JavaScript_Skills_Programme_4_60.pdf (8 pp) | QCTO skills programme document | Authority for programme details and FISA rules |
| learner_guide_-_Javascript_Programmer_.docx | GRIT Hub learner guide | Main teaching source |
| Facilitator_Guide… .docx | Teaching points and activities | Secondary source (topic level only) |
| ASSESSOR_S_GUIDE… .docx | Summative tools mapped to IAC | Assessment reference |
| Learner_Assessment_Guide… .docx | Assessment method, schedule, FISA plan | Assessment reference |
| Summative_Assessment… and Answer_Key… .docx | Open-ended questions and short model answers | Style reference only |
| Formative_Assessments… .docx | Formative activities | Reference only (structure conflicts, see section 5) |

No learner names, ID numbers or other personal information were found. The only personal-type details are GRIT Hub's business address and phone numbers in footers and blank signature blocks. These are excluded from all content.

## 2. Curriculum components (`curriculum-components.csv`)

500 components, extracted from the curriculum PDF by script (wording is verbatim, whitespace only normalised). Every module's topic weights and criterion weights add up to 100%.

| Module | Topics | Topic elements | Criteria (IAC) | Practical activities | Applied knowledge |
|---|---|---|---|---|---|
| KM-01 | 9 | 59 | 9 | | |
| KM-02 | 11 | 93 | 11 | | |
| KM-03 | 9 | 76 | 9 | | |
| PM-01 | 7 | | 9 | 20 | 7 |
| PM-02 | 8 | | 8 | 50 | 8 |
| PM-03 | 7 | | 7 | 39 | 8 |
| PM-04 | 4 | | 4 | 24 | 4 |

**ID scheme.** The curriculum reuses codes (KT0101, IAC0101 appear in every module), so IDs are prefixed with the module and topic, for example `KM-02-KT03-KT0305` (element), `KM-02-KT03-IAC0301` (criterion), `PM-02-PS03-PA0305` (practical activity).

**Granularity.** Questions will be traced to a topic element, and each element rolls up to its topic's single criterion (IAC). Sub-bullets under an element are kept verbatim in the `sub_items` column.

## 3. Coverage of the curriculum by the source documents (`coverage-map.csv`)

Learner guide coverage of knowledge elements (checked by element code and depth of text):

| Module | Elements | Covered | Thin | Not covered |
|---|---|---|---|---|
| KM-01 | 59 | 57 | 2 | 0 |
| KM-02 | 93 | 82 | 9 | 2 |
| KM-03 | 76 | 64 | 12 | 0 |

"Thin" means the guide gives a heading and under about 25 words with no code example. This is a first-pass measure, and thin elements will need added explanation, marked "ADDED - needs subject-matter check".

### Not covered
- **KM-02-KT09-KT0910 Else…if and KM-02-KT09-KT0911 Switch statement.** Neither the learner guide nor the facilitator guide teaches them. They appear only as one line in the PM-02 summary and in the assessor guide.

### Thin (KM-02)
KT0102 values, KT0105 whitespace and line breaks, KT0106 semicolon, KT0303 functions calling other functions, KT0308 return keyword, KT0309 helper functions, KT0502 iteration, KT0507 loop control, KT0513 looping backwards and loops in loops.

### Practical modules
The learner guide lists 2-3 bullets per practical skill against 1-11 curriculum activities each (133 in total). No source contains task instructions, evidence requirements or a marking rubric. Practical briefs will therefore be written from the curriculum activities and marked as added.

### Facilitator guide
It covers KM-01, KM-02 and KM-03 topics 01-04 at topic level. **KM-03 topics 05-09 (Debugging, DOM, Animation, Multimedia, REST API) are not covered.**

## 4. Content in the documents that maps to no curriculum component

- Facilitator guide: Events, Asynchronous JavaScript and Modules and Imports (as KM-03 topics), plus the PM-03 and PM-04 activities built on them (to-do app, weather app).
- Formative guide: a fourth knowledge module, Promises and async/await, event bubbling and capturing, `querySelector`, deployment to GitHub Pages.
- Learner guide (practical summaries): `for…of` loops, Symbol and BigInt, the GSAP animation library, and named game frameworks (p5.js, Phaser, Three.js).
- Answer key: Canvas API, CSS transitions, `XMLHttpRequest`.
- Learner assessment guide: UX and accessibility criteria, a presentation requirement, and a 40/30/30 assessment weighting that does not appear in the SP document.

I will not teach or assess any of these unless you approve them. Anything outside the curriculum is excluded by default.

## 5. Conflicts and ambiguities (carried into the final review report)

1. **KM-03 topic mismatch.** The facilitator guide and formative guide replace curriculum topics with Events, Async, Modules and Imports.
2. **Pass marks.** The SP document gives 75% for the FISA. The assessor guide, summative memo and learner assessment guide say 70%.
3. **FISA description.** The SP document describes a supervised practical of up to 6 hours with verbal questions. The learner assessment guide describes a multi-page web app project with a presentation. The summative document has a separate 50-mark "Final Project".
4. **SAQA ID.** Four documents label 900219-000-00-00 as a "SAQA ID". It is the curriculum code, so the SAQA ID stays TODO.
5. **Module codes.** The learner and facilitator guides head the first module 900210-000-00-KM-00 while labelling its topics KM-01-KT.., and the curriculum says 900219-000-00-KM-01.
6. **Curriculum copy-paste errors.**
   - PM-01 IAC0202 names "Pycharm".
   - PM-04 refers to "Python programming language" and a "Work Experience Module".
   - PM-03-PS07 has an empty AK0702.
   - PM-01-PS02 says "download and install JavaScript".
7. **Overlapping curriculum elements.** For example, default parameters appear in both KM-02-KT03 and KM-02-KT11, and break/continue appear in both loops and conditionals. Each question will be tagged to a single component.
8. **Technical points for the subject-matter expert.**
   - "Integer to float" (KM-02-KT07-KT0706): JavaScript has a single Number type.
   - The non-standard primitive / composite / trivial classification of data types (KM-02-KT06).
   - The answer key calls `const` "immutable"; it prevents reassignment, but object contents can change.
   - "Passed by reference" (KM-02-KT11-KT1102) is a simplification.
9. **SDLC stages.** The answer key's stages differ from the curriculum's (strategy, design, development, testing, release and ongoing support).
10. **SP document dates.** The last date for enrolment (2028) is later than the programme end date (2027).

## 6. Assumptions made (please confirm or correct)

- Examples assume **VS Code and the browser console**, not PyCharm (you answered "yes" to my tooling question).
- Exit Level Outcomes (ELO 1-3) in the SP document are not mapped to curriculum components in either document. I have not invented that mapping. The traceability matrix in Phase 6 will cover components, and I can add an ELO link if you want one.
- Existing summative and formative questions are not in live use, so they inform style only. All new questions are written fresh.

## 7. Decisions needed to pass Gate 1

1. Approve `curriculum-components.csv` as the component list (500 rows, module-prefixed IDs).
2. For the two uncovered elements (else…if, switch), do you want them written as ADDED content for subject-matter review, or sourced from you first?
3. For thin elements, may I add explanation marked ADDED?
4. Confirm that content outside the curriculum (section 4) is excluded.
5. Confirm that the curriculum's pass marks and weights are used, and that the 70% vs 75% difference goes to the review report for you to resolve.
