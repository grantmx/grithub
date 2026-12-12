/**
 * Help for short-course packages on Staff → Import a course (ADR-022;
 * design.md §14, 2026-12-06): a made-up example package, the package spec an
 * LLM can follow, a prompt to write a course from source material, and a
 * prompt to check a package before importing.
 *
 * test/contentImportShortCourse.test.ts checks that SHORT_EXAMPLE_PACKAGE
 * passes the importer's check with no errors or warnings, so this stays in
 * step with lib/contentImport/parseShortCourse.ts. Change both together.
 */

export const SHORT_EXAMPLE_FOLDER = "SC-customer-service-basics";

const CHECK_HEADER = "id,lesson,stem,option_a,option_b,option_c,option_d,option_e,correct,pinned_options,explanation";
const EXAM_HEADER = "id,module,type,stem,option_a,option_b,option_c,option_d,option_e,correct,pinned_options,explanation";
const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csv = (header: string, rows: string[][]) => `${header}\n${rows.map((r) => r.map(cell).join(",")).join("\n")}\n`;

/** [id, lesson, stem, a, b, c, d, e, correct, pinned, explanation] */
const LESSON_CHECKS: string[][] = [
  ["M01-L01-Q01", "M01-L01", "Who is a customer?", "Anyone who uses what you offer", "Only people who pay cash", "Only people you know", "", "", "a", "", "A customer is anyone who uses your product or service, paying or not."],
  ["M01-L01-Q02", "M01-L01", "Why does good service matter?", "Customers come back and tell others", "It makes products cheaper", "It is required by law", "", "", "a", "", "Happy customers return and recommend you."],
  ["M01-L01-Q03", "M01-L01", "Which is an internal customer?", "A colleague who needs your report", "A walk-in shopper", "A supplier's driver", "", "", "a", "", "Colleagues who rely on your work are internal customers."],
  ["M01-L02-Q01", "M01-L02", "What is the first step when greeting a customer?", "Make eye contact and smile", "Ask for their ID", "Tell them about specials", "", "", "a", "", "A warm, attentive greeting comes first."],
  ["M01-L02-Q02", "M01-L02", "A customer is waiting while you are on the phone. What do you do?", "Acknowledge them with a nod or a quick word", "Ignore them until the call ends", "End the call immediately", "", "", "a", "", "Let them know you have seen them."],
  ["M01-L02-Q03", "M01-L02", "Which greeting is best?", "\"Good morning, how can I help?\"", "\"What do you want?\"", "\"We're busy.\"", "", "", "a", "", "Polite and open."],
  ["M02-L01-Q01", "M02-L01", "What does active listening mean?", "Giving full attention and checking you understood", "Waiting for your turn to talk", "Writing everything down", "", "", "a", "", "Listen fully, then check your understanding."],
  ["M02-L01-Q02", "M02-L01", "Which shows you are listening?", "Repeating the main point back", "Looking at your phone", "Interrupting with a solution", "", "", "a", "", "Summarising shows you heard them."],
  ["M02-L01-Q03", "M02-L01", "Which question is open?", "\"What happened when you used it?\"", "\"Did it break?\"", "\"Is that all?\"", "", "", "a", "", "Open questions invite a full answer."],
  ["M02-L02-Q01", "M02-L02", "A customer is angry. What do you do first?", "Stay calm and let them explain", "Argue the facts", "Call security", "", "", "a", "", "Calm listening lowers the tension."],
  ["M02-L02-Q02", "M02-L02", "What should you say early in a complaint?", "\"I'm sorry this happened. Let's sort it out.\"", "\"That's not my fault.\"", "\"Nobody else has complained.\"", "", "", "a", "", "Acknowledge the problem and show you will help."],
  ["M02-L02-Q03", "M02-L02", "After solving a complaint, you should…", "Check the customer is happy with the result", "Close the file straight away", "Ask them not to complain again", "", "", "a", "", "Follow up to confirm it is resolved."],
];

/** [id, module, type, stem, a, b, c, d, e, correct, pinned, explanation] */
const FINAL_EXAM: string[][] = [
  ["M01-E001", "M01", "single", "Which of these is a customer?", "A person using your free Wi-Fi", "Nobody who doesn't pay", "Only regulars", "", "", "a", "", "Anyone who uses what you offer is a customer."],
  ["M01-E002", "M01", "single", "Good service mostly leads to…", "Repeat customers", "Lower prices", "Fewer staff", "", "", "a", "", "Customers return when they are treated well."],
  ["M01-E003", "M01", "multi", "Which are internal customers? Choose all that apply.", "A colleague waiting for stock figures", "Your manager who needs your timesheet", "A tourist asking for directions", "", "", "a;b", "", "Colleagues and managers who rely on your work are internal customers."],
  ["M01-E004", "M01", "single", "You are busy and a customer walks in. Best first action?", "Greet them and say you'll be with them shortly", "Keep working without looking up", "Ask them to come back later", "", "", "a", "", "Acknowledge them straight away."],
  ["M01-E005", "M01", "multi", "Which help a good first impression? Choose all that apply.", "A smile", "Eye contact", "Chewing gum", "Looking at your phone", "", "a;b", "", "Smiling and eye contact are welcoming."],
  ["M01-E006", "M01", "single", "Which greeting is most professional?", "\"Hello, welcome. How can I help you today?\"", "\"Yes?\"", "\"Next!\"", "None of the above", "", "a", "d", "It is polite and invites the customer to speak."],
  ["M02-E001", "M02", "single", "Active listening includes…", "Checking you understood", "Planning your reply while they talk", "Finishing their sentences", "", "", "a", "", "Check your understanding before you respond."],
  ["M02-E002", "M02", "multi", "Which are open questions? Choose all that apply.", "\"How can I help?\"", "\"What would you like to happen?\"", "\"Is it broken?\"", "", "", "a;b", "", "Open questions can't be answered with yes or no."],
  ["M02-E003", "M02", "single", "A customer repeats the same point. This usually means…", "They don't feel heard yet", "They are being rude", "They want a discount", "", "", "a", "", "Summarise what they said so they know you heard them."],
  ["M02-E004", "M02", "single", "Facing an angry customer, you should first…", "Stay calm and listen", "Explain company policy", "Raise your voice", "", "", "a", "", "Listening calmly comes before solutions."],
  ["M02-E005", "M02", "multi", "Which steps belong in handling a complaint? Choose all that apply.", "Apologise for the problem", "Agree on a solution", "Blame another department", "Follow up afterwards", "", "a;b;d", "", "Apologise, solve, and follow up. Don't blame others."],
  ["M02-E006", "M02", "single", "Why follow up after a complaint?", "To check the customer is satisfied", "To ask for a written apology", "To close the ticket faster", "", "", "a", "", "Following up confirms the problem is solved."],
];

const lesson = (front: string, body: string) => `---\n${front.trim()}\n---\n\n${body.trim()}\n`;

/** The example package: path (inside the package folder) → file text. */
export const SHORT_EXAMPLE_PACKAGE: Record<string, string> = {
  "course.yaml": `id: SC-customer-service-basics
title: "Customer Service Basics"
summary: "Welcome customers, listen well and handle complaints calmly."
final_exam:
  questions: 6
  pass_mark_percent: 70
  max_attempts: 3
`,
  "overview.md": `## Who it's for

Anyone who serves customers: in a shop, at a front desk or over the phone.

## What you'll learn

- How to welcome customers so they feel valued.
- How to listen well and handle complaints calmly.

## What you need

A phone or computer and about an hour.
`,
  "modules/01-welcoming-customers/module.yaml": `id: M01
title: "Welcoming customers"
lessons:
  - 01-who-is-a-customer.md
  - 02-greeting-customers.md
`,
  "modules/01-welcoming-customers/01-who-is-a-customer.md": lesson(
    `
id: M01-L01
title: "Who is a customer?"
estimated_minutes: 8
outcomes:
  - "Explain who counts as a customer."
  - "Tell internal and external customers apart."
audio_script: |
  A customer is anyone who uses what you offer, whether they pay or not.
  Colleagues who rely on your work are customers too: internal customers.
glossary_terms:
  - internal customer
`,
    `
## Everyone you serve

A **customer** is anyone who uses what you offer, whether they pay or not.
People who walk in, phone or message you are **external customers**.

Colleagues who rely on your work, such as a manager waiting for your report,
are **internal customers**. They deserve the same care.

## Why it matters

Customers who are treated well come back and tell others.
`,
  ),
  "modules/01-welcoming-customers/02-greeting-customers.md": lesson(
    `
id: M01-L02
title: "Greeting customers"
estimated_minutes: 10
outcomes:
  - "Greet a customer warmly."
audio_script: "Make eye contact, smile and say hello. If you are busy, let the customer know you have seen them."
`,
    `
## The first ten seconds

- Make eye contact and smile.
- Say hello: "Good morning, how can I help?"
- If you are busy, nod or say "I'll be with you in a moment."

<!-- ADDED - needs subject-matter check: the ten-second rule is a rule of thumb, not from the source material. -->

First impressions form in about ten seconds.
`,
  ),
  "modules/02-listening-and-complaints/module.yaml": `id: M02
title: "Listening and complaints"
lessons:
  - 01-active-listening.md
  - 02-handling-complaints.md
`,
  "modules/02-listening-and-complaints/01-active-listening.md": lesson(
    `
id: M02-L01
title: "Active listening"
estimated_minutes: 10
outcomes:
  - "Use open questions and summarise what you heard."
audio_script: "Give the customer your full attention, ask open questions, and repeat the main point back to check you understood."
glossary_terms:
  - open question
`,
    `
## Listen to understand

1. Give your full attention: put your phone away.
2. Ask **open questions**, such as "What happened when you used it?"
3. Repeat the main point back: "So the charger stopped working after a week?"
`,
  ),
  "modules/02-listening-and-complaints/02-handling-complaints.md": lesson(
    `
id: M02-L02
title: "Handling complaints"
estimated_minutes: 12
outcomes:
  - "Handle a complaint calmly from start to finish."
audio_script: "Stay calm, listen, apologise for the problem, agree on a solution and follow up."
`,
    `
## Four steps

1. **Listen** calmly and let the customer explain.
2. **Apologise** for the problem: "I'm sorry this happened."
3. **Agree** on a solution you can deliver.
4. **Follow up** to check they are happy.

Never argue or blame another department.
`,
  ),
  "questions/lesson-checks.csv": csv(CHECK_HEADER, LESSON_CHECKS),
  "questions/final-exam.csv": csv(EXAM_HEADER, FINAL_EXAM),
  "glossary.csv": `term,definition,first_lesson
internal customer,"A colleague who relies on your work.",M01-L01
open question,"A question that can't be answered with yes or no.",M02-L01
`,
};

/** The folder tree, with what each file is for. */
export const SHORT_EXAMPLE_TREE = `${SHORT_EXAMPLE_FOLDER}/
├─ course.yaml                  Course id, title, card summary, final exam rules, price, cover
├─ overview.md                  Optional: the course page overview (Markdown)
├─ cover.webp                   Optional: the course card / page image (or cover.jpg, cover.png)
├─ glossary.csv                 Optional: terms and definitions, linked from lessons
├─ modules/                     One folder per module, in order (01-, 02-, …)
│  ├─ 01-welcoming-customers/
│  │  ├─ module.yaml            Module id (M01), title, lesson files in order
│  │  ├─ 01-who-is-a-customer.md     Front matter + learner text (Markdown)
│  │  └─ 02-greeting-customers.md
│  └─ 02-listening-and-complaints/
│     ├─ module.yaml
│     ├─ 01-active-listening.md
│     └─ 02-handling-complaints.md
└─ questions/
   ├─ lesson-checks.csv         3+ questions per lesson (one is asked after the lesson)
   └─ final-exam.csv            The final exam bank, per module (the paper draws from it)
`;

/** The short-course package format, written for an LLM to follow. */
export const SHORT_PACKAGE_SPEC = `# GRIT Hub LMS short-course package format

A short course is a non-accredited GRIT Hub course (not QCTO). Learners read the lessons, answer one multiple-choice question after each lesson, and write an automatically marked multiple-choice final exam. Passing earns a GRIT Hub certificate of completion. There is no assessor, no moderator, no practical work and no curriculum document.

Produce one folder named SC-<short-name>/ containing UTF-8 text files only (.md, .csv, .yaml), plus at most one cover image (see course.yaml). No other images, binaries or hidden files. No personal data: no real names of private people, email addresses (use @example.com), phone numbers or ID numbers. Use South African English, plain language (about Grade 8 reading level), second person ("you").

## Ids
- Course: SC- then lowercase words joined with hyphens, e.g. SC-customer-service-basics. It is stable: re-importing the same id updates the course.
- Modules: M01, M02 … Lessons: M01-L01, M01-L02 … (the module id, then -L and two digits).
- Lesson-check questions: M01-L01-Q01 … (the lesson id, then -Q and two digits).
- Final-exam questions: M01-E001 … (the module id, then -E and three digits).
- Ids are stable: re-importing updates items with the same id. Never reuse an id for different content.

## Files
- course.yaml (required)
- modules/<nn-name>/module.yaml and the lesson files it lists (at least one module)
- questions/lesson-checks.csv (required)
- questions/final-exam.csv (required)
- glossary.csv (optional)
- overview.md (optional): the course page overview
- cover.webp, cover.jpg or cover.png (optional): the course image, named in course.yaml
Any other file is reported and not imported.

## course.yaml
- id (required), title (required), summary (optional, at most 300 characters: the course card description).
- final_exam (required): questions (paper size, 1 to 200), pass_mark_percent (default 70), max_attempts (default 3; after that the learner waits 7 days and gets the same number again), time_limit_minutes (leave out for no limit).
- subtitle (optional): one line under the title on the course page and syllabus, at most 120 characters.
- coding_partner (optional): true for a coding course (HTML, CSS, JavaScript): its lessons get Fundisa's coding panel (chat and code editor), opened from the narration orb, so give every lesson an audio_script. Leave it out for other courses.
- price_rand (optional): the price in rand, e.g. 450 or 450.50. Leave it out (or 0) for a free course. Paid courses can't be enrolled in until payment is set up.
- cover_image (optional): cover.webp, cover.jpg or cover.png at the package root, up to 4 MB, any shape (it is cropped to 16:9). cover_alt (required with cover_image): a short description of the image for people who can't see it.
No other keys.

## overview.md (optional)
Markdown, same rules as lesson bodies, no front matter, at most 20 000 characters. Shown on the course page: who the course is for, what they'll learn and what they need. Start with "##" headings.

## modules/<nn-name>/module.yaml
id (M01 …), title, lessons: the lesson file names in this folder, in teaching order. Folders are taken in name order, so start each with 01-, 02- … Every .md file in the folder must be listed.

## Lesson files (Markdown with YAML front matter)
Required front matter: id, title, estimated_minutes (whole number > 0).
Optional: outcomes (list of what the learner can do afterwards), audio_script (plain narration text for text-to-speech), video_outline (list), glossary_terms (list; each must be in glossary.csv).
Body rules: Markdown only; start with "##" headings (the page shows the title already). No raw HTML outside code blocks except <br>, <kbd>, <sub>, <sup>. Images need alt text and an https:// or / address (no embedded data). Code goes in fenced code blocks. Anything you add beyond the source material is marked with <!-- ADDED - <why it needs checking> --> so a reviewer checks it. No other HTML comments.
Keep lessons short: 5 to 15 minutes each.

## questions/lesson-checks.csv
Columns: id,lesson,stem,option_a,option_b,option_c,option_d,option_e,correct,pinned_options,explanation
- At least 3 questions per lesson (one is drawn each time; retries get a different one).
- Exactly one correct answer (a letter). 3 to 5 options, filled from a with no gaps.
- The question must be answerable from that lesson's text.

## questions/final-exam.csv
Columns: id,module,type,stem,option_a,option_b,option_c,option_d,option_e,correct,pinned_options,explanation
- type is single (one correct letter) or multi (two or more correct letters separated by ; such as a;c; at least one option must be wrong; say "Choose all that apply." in the stem).
- 3 to 5 options, filled from a with no gaps. Marking is all-or-nothing per question.
- Every module needs questions. The bank must hold at least final_exam.questions questions in total, and at least twice that so retakes get different questions. The paper draws from each module in proportion to its share of the bank.
- Don't repeat lesson-check questions word for word.

## Both question files
- pinned_options: letters that keep their position (e.g. d for "None of the above"); all other options are shuffled.
- explanation: one sentence saying why the answer is right.
- Quote any value containing a comma: "like, this". Write a double quote inside a quoted value as "".
- No trick questions; one defensible answer (or set of answers for multi).

## glossary.csv
Columns: term,definition,first_lesson. Terms unique (ignoring case). first_lesson is a lesson id or empty.

## What the LMS does with it
Everything imports as a draft. An SDP admin approves the course once, then publishes it; learners enrol themselves. The final exam opens when every lesson is done, and passing it issues a GRIT Hub certificate of completion (not a QCTO qualification).
`;

/** Paste into Claude (or another LLM) with source material to get a package. */
export const SHORT_WRITE_PROMPT = `You are writing a short online course for GRIT Hub (Garden Route Innovation and Technology Hub, South Africa) in the GRIT Hub LMS short-course package format below. I will give you the topic, the audience and any source material.

How to work:
1. First propose an outline: the course title and id, 2 to 6 modules, 2 to 5 lessons per module (5 to 15 minutes each), the outcomes per lesson, and the final exam size (usually 10 to 30 questions) and pass mark. Wait for my OK before writing the files.
2. Then write every file of the package in full, each in its own code block headed with its path (e.g. modules/01-getting-started/module.yaml). Do not leave anything out or write "and so on".
3. Teach only what the source material supports. Anything you add from general knowledge is marked <!-- ADDED - <why> --> in the lesson so a reviewer can check it.
4. Questions test the lesson outcomes, have one defensible answer (or set for multi), plausible wrong options, and a one-sentence explanation. Give each lesson 3 lesson-check questions, and give the final-exam bank at least twice the paper size, spread across the modules in proportion to their weight.
5. Before finishing, check your own package against every rule in the spec (ids, required fields, option counts, correct letters, CSV quoting, every lesson listed in its module.yaml) and fix what fails.

${SHORT_PACKAGE_SPEC}`;

/** Paste into Claude together with a short-course package to check it before importing. */
export const SHORT_CHECK_PROMPT = `You are checking a short-course content package for the GRIT Hub LMS before it is imported. The format is described below. Check the attached package against it and report problems; do not rewrite the package unless I ask.

Report, in this order:
1. Errors that will stop the import, grouped by file, with the exact file and line or row:
   - a required file is missing (course.yaml, questions/lesson-checks.csv, questions/final-exam.csv, at least one modules/<nn-name>/module.yaml);
   - course.yaml: id not in the form SC-lowercase-words, no title, summary over 300 characters, final_exam missing, questions not 1 to 200, pass_mark_percent not 0 to 100, max_attempts not 1 to 10, time_limit_minutes not 1 to 600;
   - module.yaml: id not M plus two digits, duplicate module ids, no title, no lessons, a listed lesson file missing, or a .md file in the folder that isn't listed;
   - lesson front matter: id not <module id>-L plus two digits, duplicate lesson ids, missing title, estimated_minutes missing or not a positive whole number, empty learner text;
   - a lesson with no lesson-check questions;
   - a question id in the wrong form (lesson checks <lesson>-Qnn, final exam <module>-Ennn) or used twice, an unknown lesson or module, fewer than 3 or more than 5 options, gaps between options, a correct letter that is not a filled option, a lesson check with more than one correct letter, a final-exam type other than single or multi, a single with several correct letters, a multi with fewer than two correct letters or with every option correct, a pinned option that is not filled;
   - the final-exam bank holding fewer questions than final_exam.questions;
   - a CSV row with more fields than its header (an unquoted comma) or a missing column;
   - raw HTML outside code blocks (other than <br>, <kbd>, <sub>, <sup>), images without alt text or with embedded data, HTML comments other than <!-- ADDED - … -->;
   - anything that looks like personal data (email addresses other than @example.com, phone numbers, ID numbers).
2. Warnings: lessons with fewer than 3 lesson-check questions; a module with no final-exam questions; a final-exam bank under twice the paper size; glossary terms used in a lesson but not defined; files that are not part of the format.
3. Quality notes (not blocking): questions the lesson text doesn't support, more than one defensible answer, giveaway or trick options, explanations that don't explain, lessons over 15 minutes, outcomes no question tests.

End with a one-line verdict: "Ready to import", or "Fix N errors first".

${SHORT_PACKAGE_SPEC}`;
