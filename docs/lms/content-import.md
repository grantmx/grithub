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
4. **Publish** (SDP admin only): pick the course's Learn topic, write its card description, and publish. Publishing lists the course on Learn; each lesson opens to learners only once it is approved. Admin → Courses has **Unpublish** to take it off Learn again (enrolments and content are untouched).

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

Non-accredited short courses use a slimmer package. The importer treats a package with `course.yaml` at its root as a short course; anything with `qualification.yaml` stays on the QCTO path above. Upload, check, save as draft and the terminal commands work the same way. Status: being built (ADR-022).

```
SC-podcasting-basics/
  course.yaml
  modules/
    01-planning/
      module.yaml
      01-what-is-a-podcast.md
      02-finding-your-audience.md
    02-recording/
      ...
  questions/
    lesson-checks.csv
    final-exam.csv
  glossary.csv            (optional)
```

**`course.yaml`**

```yaml
id: SC-podcasting-basics        # stable id, matched on re-import (SC- prefix)
title: Podcasting Basics
summary: Plan, record and publish your first episode.   # 300 characters max
topic: Media                    # optional, Learn topic heading
final_exam:
  questions: 20                 # paper size
  pass_mark_percent: 70         # optional, default 70
  max_attempts: 3               # optional, default 3 (then a 7-day wait, then 3 more)
  time_limit_minutes: null      # optional, default none
```

**`modules/<nn-slug>/module.yaml`**: `id` (`M01`, `M02`, …), `title`, and `lessons:` in order (file names). Module folders sort by their number prefix.

**Lessons (`*.md`)**: front matter `id` (`M01-L01`), `title`, `estimated_minutes`, then Markdown in the LMS subset (`lib/markdown.tsx`); every image needs alt text. Optional `audio_script` as for QCTO sections.

**`questions/lesson-checks.csv`**: `id, lesson, stem, a, b, c, d, e, correct, explanation, pinned_options`. At least one question per lesson (one is drawn per attempt; three or more recommended so retries vary). `correct` is one letter.

**`questions/final-exam.csv`**: `id, module, type, stem, a, b, c, d, e, correct, explanation, pinned_options`. `type` is `single` or `multi` (`correct` like `b` or `a;c`). Each question needs 3 to 5 options. The paper draws from each module in proportion to its share of the bank; the bank must hold at least `final_exam.questions` questions, and a warning shows under twice that (retakes would repeat questions).

Short courses have no KM/PM ids, curriculum components, traceability matrix, coverage map, practical briefs or added-content log. The importer creates one internal curriculum component per module so the shared tables stay the same. It also creates the final-exam blueprint and the course's open (self-enrol) cohort. Everything is a draft until one SDP admin or super admin approves the course.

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
