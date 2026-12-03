# Content importer

Loads a course content package (for example `apps/lms/content/SP-220373-js-programmer/`) into the LMS. Decision record: [ADR-019](decisions.md).

> [!IMPORTANT]
>
> Packages contain assessment questions with their answers, and this repository is public. `apps/lms/content/` is git-ignored: never commit a package.

## Run it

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

## After importing

Everything is **draft**. Each section text, question version and brief needs assessor approval, then approval by a different moderator (`lib/server/contentApproval.ts`). If a package changes something already approved, the importer creates a new version that waits for approval, and the approved version stays in use. Approved briefs are never changed by an import.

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

Errors block the import: unknown component ids, a correct answer that isn't a filled option, fewer than 3 or more than 5 options, duplicate ids, missing pinned options, sections listed without a file (or files not listed), missing front matter fields, raw HTML outside code blocks (allowlist: `br`, `kbd`, `sub`, `sup`), images without alt text or with embedded data, unsafe links, and anything that looks like an email address, phone number or ID number. Warnings and notes cover thin assessment banks (fewer than 3 questions per component), components with none, modules not built yet, CSV rows with unquoted commas and the rubric marking model.
