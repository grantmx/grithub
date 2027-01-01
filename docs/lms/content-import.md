# Content importer

Loads a course content package (for example `apps/lms/content/SP-220373-js-programmer/`) into the LMS. Decision record: [ADR-019](decisions.md).

> [!IMPORTANT]
>
> Packages contain assessment questions with their answers, and this repository is public. `apps/lms/content/` is git-ignored: never commit a package.

## From the LMS (recommended)

**Staff → Import a course** (`/staff/content-import`), also linked from Admin → Courses. SDP admins and assessors can use it (with a passkey). Design: design.md §14, 2026-12-03.

1. **Choose folder** (the package folder, e.g. `SP-220373-js-programmer/`) or **Choose .zip**. Hidden files are skipped; a single top folder and `__MACOSX/` in a zip are ignored. Limits: 3.5 MB zipped, 500 files, 15 MB unpacked.
2. **Check package**: the report shows "New course" or "Updates: <course>", what an import would create, change or leave unchanged (measured by a dry run that is rolled back), items edited in the LMS that will be kept, errors and warnings. Nothing is saved.
   While it runs, the page lists the steps (reading, course and modules, curriculum components, sections, glossary, questions, briefs, review notes, finishing) with a tick for each finished one and a count for the current one. The page posts to `/api/content-import`, which streams one line per step.
3. **Save as draft** ("Save update as draft" for a re-import; disabled while there are errors), or **Discard and import again** to drop the checked package without saving. Everything new or changed is a draft until approved in Staff → Content review.
4. **Publish** (SDP admins and super admins): saving the draft opens the course's edit page, which confirms the upload. Finish the course details there, then pick the course's Learn topic, write its card description, and publish. Publishing lists the course on Learn; each lesson opens to learners only once it is approved. Admin → Courses has **Unpublish** to take it off Learn again (enrolments and content are untouched).

The importer reads each table's existing rows once and writes in bulk (2026-12-05), so a check or import of JavaScript Programmer is about 45 database round trips: seconds from a laptop to a distant database, under a second next to it.

Under the upload box, two closed sections help prepare a package: **Prompt: check a package before importing** (copy it into Claude with the package) and **Example package structure** (folder tree, a package spec written for an LLM, and **Download example package** with a made-up course plus `PACKAGE-SPEC.md`). Both come from `lib/contentImport/examplePackage.ts`; a test keeps the example passing the check with no errors or warnings, so update it together with `parse.ts`.

The package never touches the repository, so there is no need to copy it into `apps/lms/content/`.

## Run it from the terminal

```bash
# 1. Dry run: validate and print the report. Reads the package only; no database needed.
yarn workspace lms content:import content/SP-220373-js-programmer --dry-run

# 2. Real import, as an SDP admin with an active passkey: --actor is your sign-in email (or user id).
DATABASE_URL=<url> yarn workspace lms content:import content/SP-220373-js-programmer --actor you@example.org
```

The real import refuses to run while the dry run shows errors. It runs in one transaction and can be repeated: the package's ids (`SP-…`, `KM-02`, `KM-02-S01`, `KM-02-S01-Q01`, `KM-02-B001`, `PM-02-PS07-BRIEF`) are matched within the current tenant, so a second run updates what changed and never duplicates.

## What goes where

| Package | LMS |
| --- | --- |
| `qualification.yaml` | `qualifications` (Skills Programme id, curriculum code, NQF, credits, duration, FISA hours and pass mark) and one `modules` row per module. TODO values import as empty and are listed. |
| `curriculum-components.csv` | `curriculum_components` (all modules). Topic `weight_percent` from `module.yaml` is kept as the blueprint weight. |
| `modules/*/module.yaml` + `sections/*.md` | `sections` (minutes, outcomes, source refs), `section_components`, a draft text `content_items` row, `section_media_scripts` (audio script, video outline). |
| `glossary.csv` | `glossary_terms`, linked to sections through `section_glossary_terms`. |
| `section-checks.csv` | One bank per section (`checks:<section>`), its `section_question_pools`, draft questions with version and options. |
| `assessment-bank.csv` | One bank per component (`bank:<component>`), draft questions. |
| `practical/briefs` + `rubrics` | `practical_briefs` (draft) with `brief_variants` and `brief_criteria`; expected results and assessor notes in `marking_guide` (staff only). |
| `<!-- ADDED … -->`, `added-content-log.csv` | `review_flags` on the section, question, brief or module. Removed from learner text. |
| `traceability-matrix.csv`, reports | Reference only: coverage is recomputed from the imported rows and the differences are reported. |

## Short-course packages (ADR-022)

Non-accredited short courses use a slimmer package. A package with `course.yaml` at its root is a short course; one with `qualification.yaml` stays on the QCTO path above (both together is an error). Upload, check, save as draft and the terminal commands work the same way. The parser is `apps/lms/lib/contentImport/parseShortCourse.ts`; it returns the same parsed package as the QCTO parser, so one writer imports both.

On **Staff → Import a course**, the help under the upload box has a **Short course packages** group (design.md §14, 2026-12-06), all from `lib/contentImport/exampleShortCourse.ts`:

- **Prompt: write a short course with Claude**: paste it into Claude or another AI assistant with the topic, audience and source material. It proposes an outline first, then writes every file.
- **Prompt: check a short course package**: lists every rule the importer checks.
- **Example short course**: a made-up two-module course (**Download example short course (.zip)**, with `PACKAGE-SPEC.md`), the folder tree, and the spec with **Copy spec**.

A test keeps the example passing the check with no errors or warnings, and keeps the full spec inside both prompts; change the example, the spec and `parseShortCourse.ts` together.

```
SC-customer-service-basics/
  course.yaml
  overview.md                  (optional)
  cover.webp                   (optional; or cover.jpg / cover.png)
  glossary.csv                 (optional)
  modules/
    01-welcoming-customers/
      module.yaml
      01-who-is-a-customer.md
      02-greeting-customers.md
    02-listening-and-complaints/
      ...
  questions/
    lesson-checks.csv
    final-exam.csv
```

| File | Contents |
| --- | --- |
| `course.yaml` | `id` (`SC-` + lowercase words joined with hyphens; matched on re-import), `title`, optional `summary` (at most 300 characters: the card description, used only when the course is first created), `final_exam: {questions, pass_mark_percent (default 70), max_attempts (default 3), time_limit_minutes (default none)}`. Optional `price_rand` (left out or 0 = free) and `cover_image` + `cover_alt` (see Course page fields below). |
| `modules/<nn-name>/module.yaml` | `id` (`M01`, `M02` …), `title`, `lessons:` the lesson file names in teaching order. Folders are taken in name order. |
| Lesson `.md` | Front matter `id` (`M01-L01`), `title`, `estimated_minutes`; optional `outcomes`, `audio_script`, `video_outline`, `glossary_terms`. Same Markdown rules and `<!-- ADDED - … -->` notes as QCTO sections. |
| `questions/lesson-checks.csv` | `id,lesson,stem,option_a,…,option_e,correct,pinned_options,explanation`. One correct letter; at least 1 per lesson, 3 or more recommended. Ids `M01-L01-Q01`. |
| `questions/final-exam.csv` | `id,module,type,stem,option_a,…,option_e,correct,pinned_options,explanation`. `type` is `single` or `multi` (`correct` like `a;c`, at least two right and one wrong). Ids `M01-E001`. The bank must hold the paper size; under twice the paper is a warning. |
| `glossary.csv` | `term,definition,first_lesson`. |
| `overview.md` | Optional course page overview (see Course page fields below). |

What the importer makes of it:

- `qualifications.kind = 'short_course'` with no curriculum code, NQF level or credits.
- One internal curriculum component per module (ref `M01`), so the shared tables stay the same.
- One question bank per module for the final exam (`bank:M01`).
- A draft `final` blueprint on the last module, never in person, answers not shown. It has one rule per module bank, splitting the paper in proportion to bank size (`allocateExam`).
- The course's open (self-enrol) cohort, with no end date.

Question ids are stored as `<course id>/<question id>` (e.g. `SC-customer-service-basics/M01-L01-Q01`) because question ids are matched across the tenant and short courses reuse `M01-L01-Q01`; reviewer-note fingerprints include the course id for the same reason. A published final exam is never changed by a re-import; the check reports it instead.

Short courses have no KM/PM ids, curriculum components, traceability matrix, coverage map, practical briefs or added-content log. While a short course is checked or imported, the page lists only its own steps (Reading, Course and modules, Lessons, Glossary, Questions, Final exam and enrolment, Review notes, Finishing). The report's summary line shows a "Short course" chip and the exam rules.

**Approval:** everything is a draft until an SDP admin or super admin presses **Approve whole course** in Staff → Content review (`lib/server/shortCourseApproval.ts`). That one press:

- approves every waiting lesson text and question version (recorded as both stages by the same person, which migration 0030 allows only for short courses);
- marks the course's reviewer notes as checked;
- publishes and schedules the final exam on the open cohort.

Assessors and moderators can't approve short-course items one by one. Publishing on Learn stays on Admin → Courses. After a re-import, the button approves only what changed.


## Course page fields (ADR-023)

Both package types may carry the course page fields; the parser is `apps/lms/lib/contentImport/coursePage.ts`.

| Field | Where | Rules |
| --- | --- | --- |
| Overview | `overview.md` at the package root | Markdown, same rules as lesson bodies, no front matter, at most 20 000 characters. Left out: the current overview is kept. |
| Cover image | `cover_image` + `cover_alt` in `course.yaml` or `qualification.yaml` | `cover.webp`, `cover.jpg` or `cover.png` at the package root (the only binary file a package may hold), up to 4 MB. Cropped from the centre to 16:9 and re-encoded as a 640×360 WebP with no metadata; stored privately under `course-covers/` and served only through `/courses/:id/cover`. `cover_alt` (1–200 characters) is required. A broken or disguised image is an error on the check report. Left out: the current cover is kept. |
| Subtitle | `subtitle` in `course.yaml` or `qualification.yaml` | One line, at most 120 characters, under the title on the course page and syllabus. An LMS edit to the overview or subtitle keeps both on re-import. |
| Price | `price_rand` in `course.yaml` (short courses only) | Rand, up to two decimals (`450`, `450.50`). Left out or 0 = free. QCTO programmes never show a price; `price_rand` in `qualification.yaml` is ignored with a warning. |
| Coding partner | `coding_partner` in `course.yaml` or `qualification.yaml` | `true` for a coding programme (HTML, CSS, JavaScript): its lessons get Fundisa's panel, a chat and code editor (design.md §14, 2026-12-11). Must be `true` or `false`. Left out: the current setting is kept. |

SDP admins can change all of these in Admin → Courses. A field changed there is marked as edited in the LMS (`cover_edited_at`, `overview_edited_at`, `price_edited_at`, `coding_partner_edited_at`), and later re-imports leave it alone, reporting "kept, changed in the LMS" (design.md §14, 2026-12-06).

## After importing

Everything is **draft**. Each section text, question version and brief needs assessor approval, then approval by a different moderator (`lib/server/contentApproval.ts`). Reviewers do this in **Staff → Content review** (`/staff/content-review`, design.md §14, 2026-12-03): lessons (text and section checks together), then assessment-bank questions by curriculum topic, then practical briefs. Every reviewer note (`<!-- ADDED -->` comments and added-content-log rows) on an item must be ticked **Checked** before the item can be approved. If a package changes something already approved, the importer creates a new version that waits for approval, and the approved version stays in use. Approved briefs are never changed by an import.

### Edits made in the LMS win

Assessors can fix lesson text (Markdown editor) and questions (question editor) in the LMS, and the SDP admin can change a draft brief's criteria and variants. Each such edit is marked (`edited_in_lms` / `edited_in_lms_at`), and a later import **leaves the item alone**:

- `[lms_edit]` (note): the item was edited in the LMS and the package hasn't changed it since the last import. Update the package to match the LMS.
- `[lms_conflict]` (warning): the item was edited in the LMS **and** the package changed it too. The LMS version was kept; compare the two and update one of them.

The import report counts these as `keptLmsEdits` and `conflicts`.

### Rubrics scored 0 to 4

Package rubrics that score each criterion 0 to 4 are imported with every level as criterion guidance. The LMS keeps **Met / Not yet met** per criterion, and Competent means every criterion is Met, so the rubric's `total_marks` and `pass_mark` are not used (design.md §14, 2026-12-03).

### Section narration (audio scripts)

Each section's `audio_script` is stored as an English media script. When a moderator approves the section text, its narration is queued; the daily cron (`/api/cron/section-audio`) reads it aloud with ElevenLabs and stores the MP3 privately (`lib/server/sectionAudio.ts`). Learners see a **Listen** bar with the script as its transcript.

```bash
# Counts only (no ElevenLabs requests): what is ready, pending, failed and still to generate (~credits)
DATABASE_URL=<url> yarn workspace lms content:audio
# Generate now (an SDP admin with a passkey; spends credits; also re-queues failed and changed scripts)
DATABASE_URL=<url> ELEVENLABS_API_KEY=<key> BLOB_READ_WRITE_TOKEN=<token> \
  yarn workspace lms content:audio --generate --actor you@example.org --limit 50
```

A script-only change (text unchanged, so no new approval) is picked up the next time the CLI runs with `--generate`; until then the old audio is hidden so the transcript always matches what is heard.

## Validation

Errors block the import: unknown component ids, a correct answer that isn't a filled option, fewer than 3 or more than 5 options, duplicate ids, missing pinned options, sections listed without a file (or files not listed), missing front matter fields, raw HTML outside code blocks (allowlist: `br`, `kbd`, `sub`, `sup`), images without alt text or with embedded data, unsafe links, and anything that looks like an email address, phone number or ID number. Warnings and notes cover thin assessment banks (fewer than 3 questions per component), components with none, modules not built yet, CSV rows with unquoted commas, rubrics scored in levels (a note: see above) and items edited in the LMS.
