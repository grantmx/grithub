# Decisions (ADR log) and open questions

Format: each ADR has a status (`Proposed`, `Accepted`, `Superseded by ADR-NNN`), context, decision and consequences. Nothing below is accepted yet.

## ADR-001: LMS is a separate app in the monorepo (`apps/lms`)

- **Status:** Proposed
- **Context:** `apps/web` is a public marketing site, mostly JS, with its own CSP and payment flows.
- **Decision:** a new Next.js App Router + strict TypeScript app, deployed as its own Vercel project.
- **Consequences:** separate security posture and deploy; some duplicated utilities (email) by design, to avoid touching `apps/web`/`packages/ui`.

## ADR-002: Postgres + Drizzle in `packages/db`

- **Status:** Accepted (2026-11-07): Drizzle 0.44 + drizzle-kit 0.31, postgres.js driver; schema, migrations, triggers and tests in `packages/db`
- **Decision:** Drizzle ORM with committed SQL migrations; every schema change needs a migration.
- **Alternatives:** Prisma; Supabase.
- **Consequences:** typed schema shared by the app and scripts; migrations reviewed as SQL.

## ADR-003: Object storage with signed direct uploads

> **Updated 2026-11-08:** practical evidence uses **Vercel Blob with private access** (owner's decision), not S3. Same principles: direct browser uploads, private by default, confirm step with size/type/checksum, short-lived signed links. Region control is limited; the POPIA position is noted in compliance/popia.md.

- **Status:** Proposed
- **Decision:** S3-compatible storage behind an interface; presigned direct uploads; private by default; candidate region `af-south-1`.
- **Alternatives:** Vercel Blob; Cloudflare R2.
- **Consequences:** avoids the function body limit; requires a confirm-upload step and checksum verification.

## ADR-004: Hosted media via Mux

- **Status:** Proposed
- **Decision:** text is the core content; optional audio/video is hosted on Mux with signed playback.
- **Alternatives:** Cloudflare Stream; unlisted YouTube.

## ADR-005: Passkey-first authentication, invite-only accounts

- **Status:** Accepted (2026-11-07), revised
- **Decision:** WebAuthn via SimpleWebAuthn 14 (conditional UI) with DB sessions; **email magic links as fallback** and for first-time setup; admin invitations (single use, 72 h); admin-verified recovery that revokes all passkeys and sessions; no passwords, no SMS, no public sign-up. Assessors, moderators and SDP admins must have at least one active passkey to reach marking, moderation and admin screens (proxy + server actions). Rate limits are Postgres-backed; email goes through Resend.
- **Alternatives:** Better Auth; Clerk.
- **Consequences:** strong phishing resistance; needs a clear shared-device and lost-device procedure.

> **Updated 2026-11-11 (owner's decision, design.md §14):** sign-in now leads with the **magic link** ("Send me a magic link"); the passkey becomes a second step after the link ("Confirm it's you", `/auth/confirm`) that anyone may skip, plus an optional "Sign in with passkey" shortcut. A magic link alone is a full sign-in (no limited mode, still no passwords). Step-up for staff screens is unchanged (an active passkey on the account). First SDP admin: one-off audited `admin:bootstrap` script.

## ADR-006: One-way Airtable sync via transactional outbox

- **Status:** Proposed
- **Decision:** LMS is the system of record; `SyncOutbox` rows are drained by a cron worker; minimal fields; no write-back.

## ADR-007: Seeded randomization, persisted attempt snapshots, server-only grading

- **Status:** Accepted (2026-11-08), implemented for section checks and blueprint assessments (`apps/lms/lib/randomization.ts`, `lib/paper.ts`).
- **Decision:** as specified in [randomization.md](randomization.md).

## ADR-008: Immutable question versions and append-only decisions/audit

- **Status:** Accepted (2026-11-08), enforced by database triggers (`packages/db/migrations/0001`, `0007`).
- **Decision:** QuestionVersion (with its options and rubric) becomes immutable when first served. An AssessmentDecision is final as soon as it is recorded; a change is a new row that supersedes it (a single chain, only while its moderation batch is open). Rubric marks lock once a decision exists; appeals are final once decided; a signed-off register is final; AuditLog is append-only. (The earlier rule "editable until moderated" was replaced on 2026-11-08.)

## ADR-009: Tests required for `apps/lms`

- **Status:** Accepted (2026-11-07): Vitest 3 set up in the scaffold; Playwright to be added with the first e2e flow
- **Context:** the rest of the repo has no test runner.
- **Decision:** Vitest (unit/integration, including DB against disposable Postgres) and Playwright (e2e with WebAuthn virtual authenticator), scoped to `apps/lms` and `packages/db`.

## ADR-010: Lint/TS config for the new workspaces

- **Status:** Superseded by ADR-011
- **Context:** `packages/eslint-config-custom` pins ESLint 7 / `eslint-config-next` 13, which is too old for current Next.js, and `packages/*` must not change in this phase.
- **Decision:** `apps/lms` carries its own ESLint config initially and extends `packages/tsconfig/base.json` (already `strict: true`). Upgrading the shared config is a separate, later change.

## ADR-011: Upgrade the shared ESLint config; fix packages/ui React; reuse shared packages

- **Status:** Accepted (2026-11-07)
- **Context:** the scaffold must reuse `packages/ui`, the ESLint config and the tsconfig base. `eslint-config-custom` (ESLint 7, next 13) cannot lint Next 16. `packages/ui` bundled its own React 18.3.1, which would load a second React copy.
- **Decision:** `eslint-config-custom` becomes an ESLint 9 flat config (`eslint-config-next` 16.1.4, `eslint-config-turbo/flat`, `eslint-config-prettier/flat`) and the root `.eslintrc.js` is removed. `packages/ui` declares React as a peer dependency (`^18.3.1 || ^19.0.0`), uses @types/react 19 and lints with ESLint 9. `apps/lms` extends `tsconfig/base.json`, depends on `ui` with `transpilePackages`, but renders no ui components until they are restyled with LMS tokens (design gate).
- **Consequences:** apps/web and apps/lms resolve one React (19.2.3). apps/web keeps its own legacy `.eslintrc` + ESLint 7 (its `next lint` script was already broken under Next 16); migrating it is a follow-up. LMS env vars live in the package-level `apps/lms/turbo.json`.

## ADR-012: Knowledge assessment engine

- **Status:** Accepted (2026-11-08)
- **Context:** QCTO knowledge assessments need equal curriculum coverage, papers that differ per learner, server-only grading, supervised summatives, assessor decisions, moderation, appeals and evidence for the POE.
- **Decision:**
  - Blueprints (draft, then published and fixed) hold rules "N questions from bank X / component Y", type, attempts, time limit, pass mark and answer visibility. Cohort schedules give a window (formative) or an assessment day (summative).
  - Papers are drawn by `lib/paper.ts` (seed = learner : blueprint : attempt), stored as attempt items with opaque option tokens, and never re-drawn.
  - Formatives are auto-graded with answers shown (default). For summatives the assessor opens each learner's paper after attendance and ID check; short answers are marked per rubric criterion; the assessor records Competent / Not yet competent (the pass mark is a suggestion); results are released when the moderator closes the batch.
  - Appeals within 7 days, decided by a moderator who did not make the decision: uphold, or reassess (one extra attempt). _Changed 2026-11-08 (ADR-015): there is one assessor per cohort, so the same assessor decides the reassessment, which is always moderated._
  - Paper PDFs are generated on demand with pdf-lib (deterministic; checksum audited); no file storage.
  - Question analytics (standard thresholds, `lib/questionStats.ts`) let assessors retire a question or create a new version. _Changed 2026-11-08 (ADR-015): moderators see analytics read-only and never edit question versions._
- **Consequences:** answer keys are visible only to assessors, moderators and external evaluators. Assessments need a connection. The moderation sampling rate is enforced since ADR-015. Learners are not yet notified by email when results are released.

## ADR-013: Practical assessments

- **Status:** Accepted (2026-11-08)
- **Decision:**
  - A brief has Met / Not yet met criteria and equivalent variants sharing them; publishing locks both. Mode: evidence submission or observed on an assessment day.
  - Each attempt is a submission with a seeded, stored variant (seed = learner : brief : attempt; prefers variants not done before).
  - Evidence: Vercel Blob private client uploads confirmed on the server (prefix, type, 20 MB, SHA-256, scan hook), or allow-listed https links. Viewing via `/evidence/:id` → 5-minute signed link; staff views audited.
  - Draft until "Submit for assessment"; observed submissions are started by the assessor from the register after attendance and ID check.
  - Decisions, moderation batches (per brief and cohort), release, appeals and reassessment follow the knowledge rules (ADR-012). Judgements and evidence lock once a decision exists (database triggers).
  - There is no workplace module, logbook or mentor sign-off.
- **Consequences:** uploads need JavaScript (links work without). Video is link-only, so a learner could change a linked video after submission; the URL and time are recorded. The link allow-list is in code until an admin editor exists. A real virus scanner is still to be connected.

## ADR-014: QCTO learner data model and application-level encryption

- **Status:** Accepted (2026-11-08)
- **Context:** The QCTO LEISA file (`compliance/qcto-leisa-mapping.md`) needs identity numbers, birth dates, addresses, phone numbers, race (equity) and disability. POPIA s26 treats race and health as special personal information. The repo is public and the hosting region is still open.
- **Decision:**
  - A learner QCTO profile per learner per tenant (`learner_qcto_profiles`), a QCTO record per enrolment (`enrolment_qcto_records`: readiness type, SOR status and date, FLC, AP-led SDP code override), provider and qualification accreditation periods, assessment centres, and EISA date and assessment centre per cohort. LEISA files are tracked in `qcto_submission_batches` and `qcto_submission_items` (row hash only, no PII copy).
  - QCTO code lists are GLOBAL reference tables loaded by migration from the spec; codes are kept exactly as QCTO writes them. The Stats SA area list is loaded separately from the official file.
  - Sensitive values are encrypted **in the application** (AES-256-GCM, `packages/db/src/pii.ts`), not with pgcrypto, so keys never reach the database, query logs or backups. Each value is bound to its table, column and row (AAD). Keys are versioned (`PII_ENCRYPTION_KEYS`) for rotation. ID-number uniqueness uses a keyed HMAC blind index (`PII_BLIND_INDEX_KEY`).
  - Equity and disability codes are encrypted, so they can't have foreign keys; the application validates them against the code tables before encrypting.
  - QCTO sharing consent (LEISA AH/AI) is a separate, versioned `consent_records` kind that can record a refusal.
  - Rules the database can check are enforced there (CHECKs and triggers; see `packages/db/README.md`). Rules that need decrypted values or decisions (ID check digit, gender and birth date vs ID, character sets, postal codes, "all modules competent" for SOR 01, accreditation periods, deadlines) belong to the LEISA exporter.
- **Consequences:** encrypted columns can't be searched, sorted or aggregated in SQL; equity and disability reports decrypt in the application. Losing `PII_ENCRYPTION_KEYS` loses the data, so the keys need a documented backup separate from the database backups. Changing `PII_BLIND_INDEX_KEY` means recomputing every blind index.

---

## ADR-015: Moderation sampling, verdicts and release

- **Status:** Accepted (2026-11-08). Design-gate answers in design.md §14.
- **Context:** Form 5 4.2.5 and 4.3.5 ask how moderation is conducted and how the moderator accesses formative assessments and practical evidence. ADR-012 left the sampling rate open (Q5).
- **Decision:**
  - One assessor per cohort (QCTO expects one per programme), enforced in the database. A reassessment ordered on appeal is decided by that assessor and is always in the sample.
  - The SDP admin sets a sampling rate per cohort (default 25%). The moderator picks which learners' work goes in each batch's sample; the minimum is the rate × decisions in the batch, rounded up. Moderated work can't leave the sample.
  - Verdicts: Agree, Agree with actions (the assessor ticks "Actions done" with a note) or Disagree (the assessor records a new decision; the moderator checks it again). One verdict per decision version, with comments and required actions.
  - The batch closes (and releases every result in it) only when the minimum is sampled and every sampled current decision is agreed with any actions done. The same rules are database triggers (`0017_moderation_rules.sql`).
  - Moderators work read-only on learner work, marks, decisions and question versions: the S7 view shows the exact paper (versions and option order from `AttemptItem`) or the evidence, the rubric/judgements and the decision history. They can't retire or version questions.
  - The assessor sees outcomes on the marking page and queue, a Moderation feedback list with a sidebar badge, and an email (link only) on Disagree or actions.
  - Per-batch moderation report as PDF and CSV (checksums audited). A read-only "Assessment materials" area shows banks with every version, keys and rubrics; formative blueprints with their learners' attempts (exact replays); and section checks. Formatives get no verdicts.
- **Consequences:** a cohort can't have a second or global assessor grant; changing assessor means removing the grant first. The staff notification system is not built; the badge is a count of unseen outcomes.

## ADR-016: Communication and academic support

- **Status:** Accepted (2026-11-08). Design-gate answers in design.md §14.
- **Context:** Form 5 4.2.6, 4.2.8, 4.2.10 and 4.2.11 ask how facilitators communicate with learners, which conferencing platform is used, whether facilitator notes and recordings exist, and how learners are supported.
- **Decision:**
  - One **Notification** row per recipient per event drives both the in-app bell and email. The recipient's preference for the optional types (announcements, discussions, messages, tickets) is instant, weekly digest or off; live-session schedule changes are essential and always emailed with an .ics invite. Emails carry no message text and no other learners' names, only a link.
  - Discussions are one board per module per cohort; only staff start threads; replies nest one level (database trigger). Direct messages are learner ↔ one named facilitator or the cohort's assessor, private to those two people. No attachments anywhere.
  - Abuse controls: Postgres fixed-window rate limits per user (learners 10 per 10 minutes and 60 per day; 3 tickets per day), learner reports, staff hide/dismiss. Reports on private messages go to SDP admins so a facilitator never reviews a report about themselves. Edits are allowed for 15 minutes and keep the earlier text (append-only `message_revisions`); posts, messages and ticket replies are never deleted.
  - Support-ticket targets are stamped at creation in working hours (Mon–Fri 08:00–17:00 SAST, SA public holidays computed, including Easter and Sunday→Monday); overdue status is computed on read. Vercel Cron runs the weekly digest; each run is claimed in `job_runs` so retries never email twice, and the endpoint requires `CRON_SECRET`. The daily overdue-ticket email was removed 2026-12-21: the staff list and the sidebar badge are enough.
  - At-risk flags (7 days without learning activity; 2 sections with all 3 check tries wrong in 14 days) are computed on read for staff only.
  - Live sessions use Zoom links only (Form 5 4.2.8); attendance uses the same four statuses as assessment days.
  - A per-cohort communication log (CSV/PDF) includes hidden items and earlier versions; SDP admins and external evaluators export it, and each export's SHA-256 is audited.
- **Consequences:** facilitator notes are not yet in the admin coverage report (4.2.10 follow-up). One-off proclaimed public holidays (e.g. election days) are not in the working-hours calendar. Staff have no bell; they get sidebar badges and email.

## ADR-017: Form 5 readiness dashboard, evidence pack and backups

- **Status:** Accepted (2026-11-09). Design-gate answers in design.md §14.
- **Context:** QCTO Form 5 section 4 needs a Yes/No and evidence for 25 items. Evidence was scattered across screens, and nothing recorded backups or restore tests (4.1.6; architecture.md open question 3).
- **Decision:**
  - A per-qualification dashboard computes each item's status from live data on every load (`lib/server/readiness.ts`); nothing is cached or stored. Rules live in `lib/form5.ts`: backups within 7 days, restore tests within 90, document expiry warnings 30 days ahead, at least one check question per lesson and test question sets at least as large as the draw. Topic coverage isn't computed (every topic is always loaded); the uploaded learner guide is the coverage evidence.
  - Licences and contracts were **references only** (the repo is public and the documents stay with GRIT Hub); **superseded by ADR-028 (2026-12-22)**, which attaches the file too. The learner guide was the one uploaded file: direct, private upload, verified as a PDF, checksummed, opened through audited 5-minute links.
  - The evidence pack is **one combined PDF** built by joining existing generators (paper, moderation report, communication log) behind a contents page. Learners are pseudonymised; SDP admins' exports leave out answer keys and per-question marks (`buildPaperPdf(…, { withKeys: false })`).
  - The LMS makes its own **nightly backup**: every table as JSON lines, gzipped, AES-256-GCM under `BACKUP_ENCRYPTION_KEY` (kept outside the database host), stored privately, last 7 kept. It complements, not replaces, the host's backups and point-in-time recovery.
  - Section-check retries re-ask the same question with the options reshuffled (supersedes "fresh question each time").
  - A DEMO walkthrough script drives the real server functions so the DEMO cohort has genuine evidence for every live item.
- **Consequences:** a JSON-lines dump is fine at current size but needs streaming (or host-native dumps) once the database grows; Vercel functions are capped at 300 s. Restoring means decrypting with the key and loading the rows into a scratch database (README); this is logged as a restore test by hand. The QCTO panel's "last submission batch" stays empty until the LEISA exporter is built.

## ADR-018: Hardening pass and the Capability and Security Dossier

- **Status:** Accepted (2026-11-10).
- **Context:** Before the first real cohort, the LMS needed a documented security baseline and an evidence dossier (`docs/lms/dossier/`) for QCTO evaluators and the Information Officer.
- **Decision:**
  - **Backups go to a separate private Blob store** (`BACKUP_BLOB_READ_WRITE_TOKEN`), never the evidence store; there is no fallback, so a missing store logs a failed run. Each file records row counts per table, and `backup:restore` restores into an empty scratch database and checks them (tested in CI).
  - **Least-privilege runtime role** `lms_app` (`packages/db/sql/least-privilege.sql`): row DML only, no DDL or TRUNCATE, no UPDATE/DELETE on append-only evidence tables. Migrations keep the owner role. A script, not a migration, because roles are cluster-wide and managed hosts differ.
  - **CSP with `'unsafe-inline'` scripts**, because Next.js streams page data inline and nonces would make every page dynamic. Compensated by "no raw HTML anywhere" (tested). Revisit if nonces become cheap (dossier E-05).
  - **Input boundary:** every server action reads input through `lib/server/input.ts` (UUID ids, capped text, no files or NUL bytes); a guard test enforces it.
  - **Uploads:** magic-byte checks on evidence after upload, in addition to the declared type and size.
  - **Dependency audit gate** in CI (and nightly): unwaived high/critical advisories in `lms` or `db` production dependencies fail the build; waivers expire within 90 days. `apps/lms` no longer depends on the unused `ui` package (it pulled Firebase into the LMS tree), and declares `drizzle-orm` itself.
  - External evaluators' page views are audit-logged in the proxy.
- **Consequences:** deploying this before the backup store exists makes nightly backups fail visibly on the dashboard (dossier T-12). The production database must be switched to `lms_app` by a person with owner access (T-13).

## ADR-019: Content approval workflow and the content importer

- **Status:** Accepted (2026-11-15). Changes ADR-015 for moderators: they still never edit question versions, but they now approve them.
- **Context:** Course packages (starting with SP-220373 JavaScript Programmer) arrive as Markdown, YAML and CSV with assessment questions and answer keys. Content must be checked by an assessor and then a moderator before learners see it, and loading it must never bypass that check. Before this, a new question version went live as soon as an assessor saved it, and section text and briefs had no review step.
- **Decision:**
  - **Two-stage approval** for question versions, section content item versions and practical briefs: an assessor approves, then a *different* moderator approves (`content_approvals`, append-only). Database triggers (`0026_content_approval_rules.sql`) enforce the order, that reviewers are active users holding the stage's role, and that nothing becomes active or published without both approvals. Approved versions are frozen: a change is a new version that goes through approval again. A published brief's title may still change, as before.
  - A question keeps serving its approved version until the new version is approved; the moderator's approval switches it (`lib/server/contentApproval.ts`). Moderator approval of a section text publishes it and unpublishes the version it replaces. Briefs are still published by the SDP admin, and only once approved.
  - Content that was already live when the workflow arrived was back-filled as approved (`legacy`) by the migration; legacy approvals can't be inserted afterwards.
  - **Content importer** (`yarn workspace lms content:import`, see `docs/lms/content-import.md`): a CLI only (screens go through the design gate). Dry run validates and reports, writing nothing; the real import runs as an SDP admin in one transaction, is idempotent by package ids within the current tenant, imports everything as draft and audits who, when, the package hash and counts (never question text or answers).
  - **Review flags** (`review_flags`) hold `<!-- ADDED -->` comments and added-content-log rows for reviewers; they are removed from learner text and are visible to assessors, moderators and SDP admins only. Audio scripts and video outlines are stored as optional media scripts, never as learner text.
  - The rubric's expected results and assessor notes go to `practical_briefs.marking_guide` (staff only); criteria descriptors become criterion guidance.
- **Consequences:** nothing new reaches learners until approval screens exist (they need the design gate); until then reviews can only be recorded by server code or tests. Package rubrics that score 0 to 4 don't fit the Met / Not yet met practical marking model yet and need a decision before use.
- **Update (2026-12-03):** approval screens exist: **Staff → Content review** (`/staff/content-review`, `lib/server/contentReview.ts`, design.md §14). Reviewer notes must be ticked off before an item is approved (enforced in `contentApproval.ts`); "Approve all" approves every eligible item on one page, each still its own approval record. Assessors may edit lesson text and questions in the LMS (a new version that needs approval again; the editor may approve their own edit at the assessor stage, the moderator is the independent check). Items edited in the LMS are marked (migration `0028_content_review.sql`) and a re-import leaves them alone and reports them (`lms_edit`, or `lms_conflict` when the package changed too). Rubrics scored 0 to 4: decided to keep Met / Not yet met, with every level kept as guidance.
- **Update (2026-12-05): importing and publishing from the LMS.** The importer is no longer CLI only: **Staff → Import a course** (`/staff/content-import`, design.md §14 2026-12-03) takes a package folder or .zip, shows a check report built from a rolled-back dry run (`importPackage(…, { dryRun: true })`: exact new / changed / unchanged counts, nothing written, nothing audited), then imports. SDP admins **and assessors** may import (passkey required). Only the SDP admin **publishes** (`setCoursePublished`: draft ↔ active, audited as `admin.course.published` / `admin.course.unpublished`). Publishing only lists the course on Learn: lessons, questions and briefs still need both approvals before learners see them. The CLI stays for local and scripted use.
- **Update (2026-12-05): batched writes and live progress.** One query per item made a check of JavaScript Programmer take over 10 minutes from a laptop in South Africa to the Singapore database (~340 ms per round trip). The importer now reads each table's existing rows once, makes the same per-item decisions in memory and writes in bulk with ids generated in code (~45 round trips per check or import). The page posts to `/api/content-import` (assessor or SDP admin with a passkey; same-origin only), which streams newline-delimited JSON progress per step and then the result.
- **Update (2026-12-05): super admin.** A new global role, `super_admin`, covers **course publishing only**: import, edit lesson text and questions, tick reviewer notes, approve content at **both** stages (one person may approve as assessor and then as moderator, or both in one step with "Approve as assessor and moderator"), and publish / unpublish / manage topics. It gives nothing for learner marking, moderation of decisions, appeals, practical evidence, answer-key replays or other admin screens. Migration `0029_super_admin.sql` relaxes the approval guard for super admins only (the different-person rule still applies to everyone else) and adds a trigger so only the database owner can grant, change or remove a `super_admin` grant: the app (`lms_app`) can't, so there is no screen for it; it's granted with `yarn workspace db db:super-admin grant <email>` using the owner URL (audited as `owner.super_admin.granted` / `.revoked`, ids only). Every approval by a super admin is audited with `asSuperAdmin: true`, so a single-person sign-off is visible to a QCTO evaluator. Trade-off accepted by the SDP: one person can take content live without an independent second check.

## ADR-020: Section narration with ElevenLabs

- **Status:** Accepted (2026-12-03). Design-gate answers in design.md §14.
- **Context:** Content packages carry an `audio_script` per section. Learners on mixed connections benefit from hearing the section, and more languages are planned.
- **Decision:** Narrate each section's audio script with ElevenLabs text-to-speech (`eleven_v4`, one voice, MP3 64 kbps) once the section text is approved. `section_audio` (one row per section and language, tenant-ready) records a hash of script + voice + model + format, so only changes are regenerated; files live in the private Blob store and are opened through a signed link issued after an enrolment check. Generation runs from a daily cron and an SDP-admin CLI (`content:audio`), never from a learner request. Audit entries hold section ids, language and counts only.
- **Consequences:** ElevenLabs credits are spent per approved script version (~1 credit per character; the JavaScript Programmer package is ~54,000 characters). Narration appears the day after approval unless the CLI is run. Audio is hidden whenever the stored file no longer matches the current script. Adding a language needs its own scripts (no machine translation yet).

## ADR-021: Database migrations run in the Vercel build

- **Status:** Accepted (2026-12-05). Decided with the product owner on 2026-12-03.
- **Context:** Migrations were applied by hand (`yarn workspace db db:migrate` with the owner's connection string), so a deploy could ship code that needs a migration nobody had run. The app connects as `lms_app`, which can't change the schema.
- **Decision:** `yarn workspace db db:migrate:deploy` (`packages/db/src/deployMigrate.ts`) runs before `next build` in the LMS build.
  - **Preview builds are the dry run:** they create a temporary Neon branch copied from production (`NEON_API_KEY`, `NEON_PROJECT_ID`), apply the pending migrations and the `lms_app` grants to it, list them in the build log and always delete the branch. A failing migration fails the preview.
  - **Merging to main is the approval:** the production build applies the same migrations to production (`MIGRATION_DATABASE_URL`, the owner role, Production only) under a Postgres advisory lock, then re-applies the grants. A failure stops the deploy and the previous version keeps serving.
  - Local and development builds do nothing. Logs hold migration names, counts and timings only.
- **Consequences:** migrations run while the previous version is still live, so they must be backwards compatible (expand, then contract in a later deploy). A preview build without Neon settings skips the dry run with a warning. The Neon API key lives only in Vercel's Preview environment and should be project-scoped. `db:migrate --dry-run` lists pending migrations by hand.

## ADR-022: Non-accredited short courses and GRIT Hub certificates

- **Status:** Accepted (2026-12-06). Decided with the product owner on 2026-12-06; design-gate answers in design.md §14.
- **Context:** GRIT Hub also runs short courses that are not QCTO-aligned. They have no assessor or moderator: learners read the lessons, answer the per-lesson check, and write a short final knowledge exam. Passing earns a certificate of completion issued by GRIT Hub. Until now every layer of the LMS assumed a QCTO programme (required curriculum code and NQF level, assessor decisions released by moderation, two-stage content approval, the QCTO learner profile, invite-only accounts, no certificates).
- **Decision:**
  - `qualifications.kind` (`accredited` | `short_course`, default `accredited`). Curriculum code and NQF level are required only for accredited courses. Everything QCTO (summatives, practicals, moderation, Form 5, LEISA, the QCTO profile and consent) applies only to accredited courses.
  - **Questions:** multiple choice only (single or multi), all marked automatically. The per-lesson checks work exactly as for accredited courses (answered, not scored). There is no module quiz.
  - **Final exam:** a `final` blueprint (on the course's last module, never in person), drawn from per-module banks. It opens once every lesson is complete. Defaults: 70% pass mark, 3 attempts, no time limit; `course.yaml` may override. After 3 failed attempts there is a 7-day wait, then 3 more attempts open automatically. Answers are not shown after an attempt, so the bank does not leak.
  - **Outcome:** a graded final attempt at or above the pass mark completes the enrolment and issues a certificate in the same transaction. No person decides the outcome, and nothing enters the marking or moderation queues.
  - **Content approval:** one sign-off by an SDP admin or super admin (**Approve whole course** in Content review) approves every waiting lesson text and question version, marks the course's reviewer notes as checked and opens the final exam (audited with ids and counts). The database records it as both stages by the same person, allowed for short courses only. Accredited courses keep the two-stage rule (ADR-019).
  - **Accounts and enrolment:** open sign-up (name + email → verification link → passkey), rate-limited, with the same response whether or not the email exists. Signed-in learners press **Enrol** on a published short course; they join that course's standing open cohort (no end date, self-paced). Payment is a separate later project.
  - **Learner identity:** short-course-only learners confirm the name for the certificate and an SA ID number (checksum validated) or a passport number and country, stored encrypted with a blind-index hash (`learner_identities`), plus the GRIT POPIA notice. No QCTO sharing consent. Joining an accredited programme later still requires the full QCTO profile (prefilled where possible).
  - **Certificates** (`certificates`): one per enrolment, numbered `GH-YYYY-NNNNNN` (prefix from tenant constants). The PDF (A4 landscape) shows name, ID or passport number, course, date passed, number, QR code, one fixed signatory (from `certificate_settings`) and the line "Certificate of completion. This is not a QCTO-accredited qualification." The PDF is rendered on demand, never stored. The learner downloads it from the completion page or "My certificates", and gets an email with a link (no attachment). A public verify page (`/verify/:number`, noindex, rate-limited) shows valid/not found, name, course, date and number, never the ID. SDP admins can reissue with a corrected name (same number, version + 1, audited). No revocation for now.
  - **Reporting:** staff progress reports include final attempts and certificates; Airtable rows follow the Airtable mapping once that sync is built and the owner approves the fields.
- **Implementation notes (2026-12-06):**
  - A completed enrolment keeps access to the course, its results and the certificate (`requireEnrolment` accepts active and completed).
  - Attempts on a final exam come in blocks of `max_attempts`. The next block opens `FINAL_RETRY_WAIT_MS` (7 days) after the last attempt of a block was submitted.
  - The certificate is issued inside the grading transaction. The bell notification and email follow and always send (no preference applies).
  - The PDF embeds Inter and Playfair Display (`apps/lms/public/fonts`, OFL), with the QR code drawn as vectors.
  - Signatures are normalised to a PNG of at most 800 × 300 and kept in the private evidence store.
- **Consequences:** This supersedes the README non-goal "Issuing certificates" for short courses only; the QCTO still certifies accredited qualifications. The import package for short courses is a separate slim format (`course.yaml`, see content-import.md); the importer synthesises one curriculum component per module so the existing tables and NOT NULL references stay unchanged. Open sign-up exposes the LMS to the public: rate limits, no account enumeration, and audit payloads with ids only. The QCTO advertising restriction (phases.md) still applies to accredited programmes. Short courses are outside Form 5.

## ADR-023: Public course pages and course card media

- **Status:** Accepted (2026-12-06). Decided with the product owner on 2026-12-06; design-gate answers in design.md §14.
- **Context:** Learn's course cards had only a title, level, a 300-character summary and one button, and every Learn page needed sign-in. Learners need to read about a course (description, outline, syllabus) before committing, and short courses (ADR-022) need a page that can be shared.
- **Decision:**
  - Courses gain an optional **cover image** (private Blob key + alt text) and an optional **overview** (Markdown, lesson subset). Both come from the import package and SDP admins can replace them in Admin → Courses.
  - A **course page** per published course (L30) shows the overview, an outline built from modules and lessons, and a generated syllabus PDF. It is **public**: signed-out visitors can read it and download the syllabus. Only published courses are shown, and nothing about learners or assessment content appears (no questions, options or rubrics).
  - **QCTO risk accepted:** phases.md records QCTO guidance that SDPs should not advertise qualifications before accreditation is confirmed. The product owner chose to make accredited course pages public as well, accepting that risk. Accredited courses still cannot be self-enrolled (I'm interested only), and website copy still goes through review.
  - **Self-enrol** for free short courses: Enrol (card or page) adds the learner to the course's open cohort and opens the first lesson. Signed out, Enrol goes through sign-up (or sign-in) carrying the course, and enrols automatically afterwards when the course is free.
  - **Price:** every course is free or paid (`price_cents`, rand; null = free), from course.yaml and Admin → Courses. Paid courses show their price but cannot be enrolled in until the purchase flow is designed and built (separate project); they offer I'm interested instead.
- **Consequences:** New public routes need access rules and tests; the cover image is served through a route that checks the course is published (no direct storage links). Revisit public accredited pages if the quality partner objects.
- **Amended 2026-12-15:** course pages live at `/learn/courses/<id>` (and bundle pages at `/learn/bundles/<id>`), beside the now-public Browse courses (`/learn/browse`); the old `/courses/…` and `/bundles/…` addresses redirect permanently (`next.config.ts`). See design.md §14, 2026-12-15.
- **Amended 2026-12-16:** a public **course feed**, `GET /api/public/courses` (`apps/lms/app/api/public/courses/route.ts`, shaped by `apps/lms/lib/publicCourses.ts`), lists the published courses as JSON (title, summary, kind, NQF level, price label, absolute page and cover URLs, topics) so the marketing site (grithub.org.za) can render its program cards from the LMS. It is the signed-out catalogue view: no learner data, no interest flags, cached 5 minutes. Course and bundle covers are sent with `Cross-Origin-Resource-Policy: same-site` (every other route stays `same-origin`) so the marketing site, on the same registrable domain, can show them (`CROSS_SITE_IMAGE_PATHS` in `apps/lms/lib/securityHeaders.ts`).

## ADR-024: Bundles and payments (PayFast, Please Invoice Me)

- **Status:** Accepted (2026-12-13). Design-gate answers in design.md §14; plan in [bundles-and-payments.md](bundles-and-payments.md). Built in four phases. **Phase 1 (PayFast for single courses) built 2026-12-13** against the PayFast sandbox: migration 0038 (orders, order lines, seats; money records can't be deleted; enrolling a seat holder places the seat), `lib/payfast.ts`, `lib/server/orders.ts`, `/api/payfast/itn`, `/orders/<id>`, Admin → Orders. **Phase 2 (bundles) built 2026-12-13**: migration 0039 (bundles, bundle courses, bundle order lines), `lib/bundleOffer.ts`, `lib/server/bundles.ts`, `/bundles/<id>`, Admin → Courses → Bundles. **Phase 3 (buying for others) built 2026-12-13**: migration 0040 (order recipients with hashed 30-day claim links, unclaimed seats, `order_lines.buyer_included`), `lib/checkout.ts`, `lib/server/checkout.ts`, `lib/server/claims.ts`, the Who page `/checkout/<course|bundle>/<id>`, `/claim/<token>`, `/claimed/<id>`, the "place waiting" panel on Home and Learn, Resend / Give to someone else on the buyer's order, and Move on Admin → Orders. **Phase 4 (PIM receipts) built 2026-12-13**: PIM's receipt API for one-off payers (pleaseinvoice.me repo), migration 0041 (receipt fields on orders), `lib/pim.ts`, `lib/server/receipts.ts`, View receipt for the buyer, and Receipts not issued / Try again on Admin → Orders. ADR-024 is fully built. **Amended 2026-12-14: Paystack replaces PayFast** (see below and "Paystack switch" in bundles-and-payments.md): migration 0042 (`orders.paystack_reference`), `lib/paystack.ts`, `/api/paystack/webhook`; `lib/payfast.ts` and `/api/payfast/itn` removed.
- **Context:** ADR-022 and ADR-023 left payment as a separate project: paid courses show their price but offer only "I'm interested". GRIT Hub wants to sell single courses and **bundles** (several courses in one payment), including accredited programmes, and to let one person pay for others.
- **Decision:**
  - **PayFast** (hosted page, signed form post; sandbox first; production off until `PAYFAST_MODE=live`). **Amended 2026-12-24:** the original choice, replaced by Paystack on 2026-12-14, is back because GRIT Hub cancelled its Paystack account. The ITN, checked by signature, source, merchant and amount and confirmed with PayFast's validate call, is the only proof of payment; fulfilment is one idempotent transaction per order. Orders paid with Paystack keep their reference in `orders.paystack_reference`.
  - **Bundles** are admin-defined sets of courses priced at the sum of their courses' listed prices (no discount; courses without a price can't be bundled).
  - Buying a **short course** enrols the holder at once. Buying an **accredited programme** creates a **paid seat** that staff complete (QCTO details, cohort placement), so accredited enrolment stays staff-controlled.
  - **Buying for others:** seats with emailed one-time claim links.
  - Buyers exist only in the LMS. **Please Invoice Me** issues GRIT Hub's **receipt** for each paid order (GRIT Hub isn't VAT registered), after a PIM API extension for receipts with a one-off payer.
  - **Refunds** are done in PayFast and marked in the LMS by an SDP admin, which withdraws what the order created.
- **Consequences:** The LMS starts handling money. New public endpoint (the PayFast ITN), new tables (orders, order lines, seats, invites, bundles), new env vars, and a dependency on PIM. No card data touches the LMS. The README non-goal around payments is superseded for courses sold by GRIT Hub.

## ADR-025: Monthly rolling groups for paid courses

- **Status:** Accepted (2026-12-15). Design-gate answers in design.md §14 (2026-12-15, "Monthly groups"). **All five phases built 2026-12-15** (placement and access gating, cap and facilitator split, bundle order, moves and deferral, reminders, nudges, pacing guide, Intakes report; tests also in `test/monthlyPlacement.test.ts` and `test/monthlyGroupsStaff.test.ts`). Phase 1: migration 0046 (`qualifications.intake`, `cohorts.rolling`, `course_staff`, `enrolments.facilitator_id` and `ended_reason`, `seats.waits_for_seat_id`), `lib/intake.ts`, `lib/server/monthlyGroups.ts`, the "Monthly groups" panel on Admin → Courses → Edit, and the nightly `/api/cron/monthly-groups` job. Tests: `test/intake.test.ts`, `test/monthlyGroups.test.ts`.
- **Context:** Online paid courses should be easy to join at any time, but GRIT Hub still tracks learners in groups (staff, ratio, QCTO enrolment files, moderation). Until now a paid short course put buyers in one never-ending open cohort, an accredited purchase waited for staff to place it, and a bundle opened every course at once.
- **Decision:**
  - A paid course with **intake "monthly"** (set per course by an SDP admin) gets a **group (rolling cohort) starting on the 1st Monday of each month**, or the next working day after an SA public holiday. A nightly job keeps the next 2 months' groups ready, named "Feb 2027".
  - A group runs **duration_days calendar days** (accredited: from the Skills Programme document; short courses default to 30). Then **access closes**: unfinished learners see a closed card and can ask to be moved; completed learners keep only their certificate and results (this amends ADR-022 for paid courses).
  - Buyers (and claimers) join the **next** start; paying on the start day joins that day's group. Before the start only the first section is open. Accredited buyers are placed automatically (amends ADR-024); their QCTO details are due 21 working days after the start, as for every cohort.
  - **Bundles run in order**: the next course starts in the first group after the learner finishes the previous one or its group closes.
  - **Staff are set per course** (`course_staff`) and copied into every group that hasn't started. **Cap: 20 learners per facilitator**; learners are shared out evenly and each facilitator's lists show their own learners. A full group sends buyers to the next month.
  - Learners may **defer** themselves until 14 days after the start; staff can **move** a learner later. Both start fresh in the new group.
  - Free courses keep the open cohort (self-paced, no groups). 12-month Occupational Certificates keep fixed cohorts with EISA dates; monthly groups have no EISA.
  - **First intake is Feb 2027 (2026-12-23, owner).** No monthly group starts before `FIRST_START_ON` in `lib/intake.ts` (Mon 1 Feb 2027), so a buyer today joins Feb, not Mon 4 Jan. The 1st-Monday rule is otherwise unchanged; remove the floor once it is in the past.
- **Consequences:** Many more cohorts (one per paid course per month), all created and staffed automatically. `requireEnrolment` must choose the learner's current enrolment and gate content by the group's dates. Learners already in open cohorts of paid courses stay there.

## ADR-026: Global Form 5 answers

- **Status:** Accepted (2026-12-21, owner).
- **Context:** GRIT Hub built and owns the LMS, and the Form 5 section 4 dashboard was asking for the same evidence per course (notably a curriculum reference for each qualification to show 4.4 is not applicable). Several items are the same for every course: operating system, LMS ownership and capacity, connectivity, ISP, conferencing licence, backups.
- **Decision:**
  - Items 4.1.1, 4.1.3, 4.1.4, 4.1.5, 4.1.6 and 4.2.9 are answered **once for the organisation**, using the wording in `docs/lms/compliance/form5-global-answers.md` (hub computers run Windows and macOS; learners may use their own devices; fibre line with inverter/UPS; the ISP is Afrihost; paid Zoom Pro; LMS self-built so no vendor licence).
  - **4.4.1 to 4.4.3 are Not applicable for every accredited course** (no GRIT Hub programme has a Workplace module). The dashboard no longer needs a per-course curriculum reference; it stays available as optional extra evidence.
  - The LMS developer holds both **system owner** and **technical custodian** roles for now (dossier T-01); a deputy role is still to be named.
- **Consequences:** `readiness.ts` returns `na` for 4.4 whatever the course, so a new accredited course never shows "Needs attention" there. If a qualification with a Workplace module is ever added, this ADR must be reopened and the rule made per qualification. Rows computed from cohort activity (4.2.3 to 4.2.8, 4.2.10, 4.2.11, 4.3.x) and the per-qualification learner guide (4.2.2, 4.3.2) cannot be answered globally and still turn Ready only when a cohort or guide exists. Honest gaps stay on record: no backup internet line or generator, load-test figures not yet measured, quality-partner acceptance of the self-built LMS evidence (T-21) not yet confirmed.

## ADR-027: Practice endpoint for the HTML Programmer practicals

- **Status:** Accepted (2026-12-21, owner). Built on branch `feat/lms-practice-endpoint`; ships **switched off** (`PRACTICE_ENDPOINT_ENABLED`).
- **Context:** Learners on the HTML Programmer skills programme (SP-230372) need a public test API that answers `fetch()` and `<form>` posts from pages on `localhost:5500` and GitHub Pages, in place of httpbin.org and a facilitator's server. Some practicals also need live WebSocket messages. The LMS is the only GRIT Hub app with a database and a public API surface, but it holds learner records.
- **Decision:**
  - **`/api/practice` in the LMS app**, public and cross-origin by design (`*`, no credentials): echo (`/post`, `/get`), saved collections (`/<name>`), `/slow`, `/fail`. It reads no session, user or other LMS table and only `PRACTICE_*` environment variables. Off unless `PRACTICE_ENDPOINT_ENABLED` is exactly `true` (503 otherwise).
  - **Storage in a separate practice database** (owner decision 2026-12-21: "let's do a separate DB"), reached only through `PRACTICE_DATABASE_URL`: a free Neon project, not the LMS one. Two tables, `practice_items` and `practice_rate_buckets`, defined in `apps/lms/lib/server/practiceSchema.ts` and created by `yarn workspace lms practice:migrate`; they are **not** in `packages/db` or the LMS migrations. They have no `tenant_id` (the tenancy rule is for LMS tables; this database holds no LMS data). The practice code never opens the LMS connection, and a test checks it. Items expire after 24 hours and a collection keeps 100; a daily cron purges. 16 KB per saved item and 20 000 rows in all keep it inside a free project (1 GB).
  - **Rate limit** 60 requests a minute per IP (`PRACTICE_RATE_LIMIT_PER_MINUTE`), counted in the practice database so it holds across serverless instances, and in memory per instance if that database is unreachable.
  - **WebSockets are a separate service**, `services/practice-ws`, because Vercel functions cannot hold a connection open and nothing else in the repo runs as a long-lived process. It is a standalone package (not a Yarn workspace) with a Dockerfile, deployed by hand to **Render's free web service** (owner decision 2026-12-21: "something that is free"). Nothing is deployed by this change.
- **Consequences:** Practice data never shares a database with learner records, and a practice outage or flood cannot touch the LMS pool. A second database to set up once (and a Neon project to keep an eye on: free-plan limits can change). Behind a shared network (a class in the hub) learners share one rate limit. Render's free WebSocket host sleeps after 15 idle minutes and takes about a minute to wake, so a facilitator opens its `/health` address a couple of minutes before a class; free-plan terms can change, and a paid instance removes the sleep. A learner who ignores the warning and posts personal data creates data that is deleted within 24 hours but is not covered by the LMS's POPIA controls; the banner and the handout say so.

## ADR-028: Files attached to manual Form 5 documents

- **Status:** Accepted (2026-12-22, owner).
- **Context:** The five manual Form 5 rows (4.1.1 OS licence, 4.1.3 LMS ownership and hosting, 4.1.4 connectivity, 4.1.5 ISP contract, 4.2.9 Zoom licence) held only a reference ("kept in the Compliance folder"). An evaluator could not open anything from the dashboard, and the evidence pack could not show the document.
- **Decision:**
  - Each manual row takes **the file itself**: PDF, JPEG/PNG/WebP photo, Word or Excel, up to 20 MB, uploaded directly from the browser to the private evidence store (never this public repo). The server checks the type, the extension and the file's first bytes, records a SHA-256 and attaches it to the item's current document record.
  - **A row is Ready only once its file is attached** (a reference alone now shows "Manual document needed"). Existing references without a file therefore return to that state until a file is attached.
  - On the row: an **Attach file** button; once attached, the file's link with an **✕** that removes it so another can be uploaded. Attaching a file with no reference creates one named after the item, which the admin can refine in "Record document reference"; editing the reference keeps the file.
  - Files open through audited 5-minute signed links (SDP admins and external evaluators); upload, removal, rejection and every view are audited with ids, item code and checksum only. The evidence pack lists each file's name, size and SHA-256 (it does not embed the files).
  - Staff black out account numbers, card digits and licence keys on the copy before uploading.
- **Consequences:** Migration 0048 adds five nullable columns (backwards compatible). The file store is the evidence Blob store, so T-27 (second copy of Blob files) now also covers these documents. The SOP wording "record a reference only" is updated.

## ADR-029: Learners can download the learner guide

- **Status:** Accepted (2026-12-23, owner).
- **Context:** The learner guide PDF was uploaded only as Form 5 coverage evidence (4.2.2, 4.3.2) and opened by SDP admins and evaluators. An evaluator could fairly ask where learners get it.
- **Decision:** A **Learner guide** button with a download icon sits beside Start/Continue on the programme card and the programme page. It uses the same current PDF. `/learn/guide/:qualificationId` requires a signed-in learner enrolled in that programme (not a closed group that did not complete) and redirects to a 5-minute signed link that saves the file. Rate limited per learner; not audited per download (like library opens).
- **Preview:** the course preview page shows the same button, served from `/preview/guide/:qualificationId` for staff who can preview (disabled until a guide is uploaded).
- **Consequences:** No schema change. Uploading a new guide version replaces what learners download. The file stays in private storage; the link is never public.

## Open questions

### Compliance and governance

1. Confirm against **each curriculum document** that there is no Workplace module (Form 5 4.4 marked N/A).
2. What does QCTO / the quality partner accept as "valid LMS licence" evidence (4.1.3) for a self-built LMS?
3. Which quality-assurance body applies to each programme now (QCTO directly, or a delegated body)? Confirm MICT SETA's current role.
4. Is internal summative assessment run by the SDP for these curricula, and what is the exact terminology/form expected (e.g. statement of results)?
5. ~~What moderation sampling rate is required?~~ Set per cohort by the SDP admin (default 25%), at least that share of each batch, picked by the moderator (ADR-015, 2026-11-08). Confirm the rate each quality partner expects.
6. What are the record retention periods for POE and assessment records?

### Data and POPIA

7. DB, storage and function region: South Africa (`af-south-1` / `cpt1`) vs EU. Which providers? Cross-border transfer basis if not SA.
8. Information Officer, operator agreements with each processor, privacy notice for learners, and data-subject request process.
9. Which minimal fields go to Airtable, and who has access there?
10. ~~Backup frequency, retention, PITR, and restore-test schedule (Form 5 4.1.6).~~ LMS nightly encrypted backup, 7 kept, restore test at least every 90 days (ADR-017). Still open: the host's own backup/PITR settings once the host is chosen.

### Product

11. ~~Does a section check gate progress, or is it advisory?~~ Learner must answer (right or wrong) before "Mark as completed"; up to 3 attempts (design.md, implemented 2026-11-08).
12. ~~Max attempts, pass marks and feedback visibility per assessment kind.~~ Summative: 1 + 1 reassessment by default (configurable), answers hidden, assessor decides with the pass mark as a suggestion. Formative: answers and explanations shown after submitting, 3 attempts by default. Pass mark per blueprint. Appeals within 7 days (decided 2026-11-08).
13. ~~Should facilitators see answer keys/memos?~~ No. Only assessors, moderators and external evaluators see keys, replays and analytics (decided 2026-11-08).
14. Shared lab computers: own-phone passkeys (hybrid QR flow), per-learner enrolment of hub machines, or staff-issued supervised sessions?
15. ~~Offline/load-shedding tolerance needed on assessment days?~~ Online only: every answer saves to the server; a dropped connection keeps the unsent answer on screen and retries; learners resume on any device; the assessor can pause (the clock stops) and add extra time, all audited (decided 2026-11-08).
16. Conferencing platform and licence (Form 5 4.2.8–4.2.9).
17. Languages: English only, or additional languages for content/UI?
18. Content authoring and import: who writes content? Format decided 2026-11-08: Markdown subset (see apps/lms/lib/markdown.tsx); authoring/import UI still open.
19. Learner page weight: Next.js App Router + React 19 ship ~134 KB gzip of runtime, so the section page is ~197 KB on first load vs the 150 KB budget in design.md §11 (later navigations ~16 KB, within budget). Revise the budget or change approach?

### Engineering

19. Managed Postgres provider and connection pooling approach.
20. Upgrade path for the shared ESLint config (separate change, outside this phase).
21. ~~Which email provider becomes the single LMS sender?~~ Resend (decided 2026-11-07).
22. Bootstrap of the first production SDP admin (one-off audited CLI script).
23. Should step-up also require a _recent_ passkey sign-in (not just having a passkey)? Deferred by product owner on 2026-11-07.

## ADR-030: Google Analytics on the buying journey, after consent

**Date:** 2026-12-27. **Status:** accepted.

**Context:** GRIT Hub wants to measure how course views turn into sign-ups and sales, across the website and the LMS.

**Decision:** GA4 through `gtag.js` directly (no Tag Manager in the LMS), using the website's property. It loads only when `NEXT_PUBLIC_GA_ID` is set, the visitor has allowed analytics, and the page is on the list in `lib/analyticsPaths.ts`. Addresses are cleaned before sending (no order ids, tokens or private query strings). Events: `view_item`, `begin_checkout`, `purchase`, `sign_up`; none carry personal data. Google Ads imports conversions from GA4; the LMS has no Ads tag.

**Consequences:** the CSP allows Google's script and collection domains. A buyer who never returns from PayFast is not counted (compare with Admin → Orders; a server-side event from the ITN would close the gap). GA4's "page changes based on browser history events" must be off, so it doesn't record addresses the app didn't clean.
