import { pgEnum } from "drizzle-orm/pg-core";

// accredited: a QCTO programme (everything QCTO applies).
// short_course: non-accredited, auto-marked, GRIT Hub certificate (ADR-022).
export const courseKind = pgEnum("course_kind", ["accredited", "short_course"]);

// How learners start a course (ADR-025): fixed cohorts staff create, or a new
// group on the 1st Monday of every month (paid courses).
export const courseIntake = pgEnum("course_intake", ["fixed", "monthly"]);

// Why a withdrawn enrolment ended (ADR-025), for the intake report.
export const enrolmentEndReason = pgEnum("enrolment_end_reason", ["deferred", "moved", "closed"]);

// The identity document on a short-course certificate (ADR-022).
export const learnerIdType = pgEnum("learner_id_type", ["sa_id", "passport"]);

// Programmes have ONLY Knowledge and Practical modules. There is deliberately
// no "workplace" value (docs/lms/README.md, domain-model.md).
export const moduleType = pgEnum("module_type", ["knowledge", "practical"]);

// Staff and evaluator roles. Learners get access through an enrolment, not a role grant.
export const staffRole = pgEnum("staff_role", [
  "facilitator",
  "assessor",
  "moderator",
  "sdp_admin",
  "external_evaluator",
  // Course publishing only (design.md §14, 2026-12-05): import, edit, review
  // notes, both approval stages, publish. Not learner marking or moderation.
  // Granted only with the database owner (`db:super-admin`), never in the app.
  "super_admin",
]);

export const userStatus = pgEnum("user_status", [
  "invited",
  "active",
  "suspended",
]);

// Text is the core of every section; audio and video are optional extras.
export const contentKind = pgEnum("content_kind", [
  "text",
  "audio",
  "video",
  "document",
  "external_link",
]);

export const publishStatus = pgEnum("publish_status", ["draft", "published"]);
export const lifecycleStatus = pgEnum("lifecycle_status", [
  "draft",
  "active",
  "retired",
]);
export const qualificationStatus = pgEnum("qualification_status", [
  "draft",
  "active",
  "archived",
]);

// short_answer items are marked by an assessor against a rubric (summative only).
export const questionType = pgEnum("question_type", [
  "single",
  "multi",
  "short_answer",
]);
// "final": the auto-marked final exam of a non-accredited short course (ADR-022).
export const blueprintKind = pgEnum("blueprint_kind", [
  "section_check",
  "formative",
  "summative",
  "final",
]);
export const attemptStatus = pgEnum("attempt_status", [
  "in_progress",
  "submitted",
  "graded",
  "void",
]);

export const decisionOutcome = pgEnum("decision_outcome", [
  "competent",
  "not_yet_competent",
]);
export const moderationOutcome = pgEnum("moderation_outcome", [
  "upheld",
  "referred_back",
]);
export const batchStatus = pgEnum("batch_status", ["open", "closed"]);

// A learner appeal against a released decision, decided by a moderator.
export const appealStatus = pgEnum("appeal_status", [
  "open",
  "upheld",
  "reassess",
]);

export const enrolmentStatus = pgEnum("enrolment_status", [
  "active",
  "completed",
  "withdrawn",
]);
export const attendanceStatus = pgEnum("attendance_status", [
  "present",
  "absent",
  "late",
  "excused",
]);

export const ticketCategory = pgEnum("ticket_category", [
  "academic",
  "technical",
  "admin",
]);
export const ticketStatus = pgEnum("ticket_status", [
  "open",
  "in_progress",
  "resolved",
  "closed",
]);

export const syncStatus = pgEnum("sync_status", ["pending", "sent", "failed"]);

// Communication (design.md §14, 2026-11-08).
// Email for optional notification types: instant, weekly digest, or off.
export const emailFrequency = pgEnum("email_frequency", [
  "instant",
  "digest",
  "off",
]);
export const notificationKind = pgEnum("notification_kind", [
  "announcement",
  "discussion",
  "message",
  "ticket",
  "session",
  // A GRIT Hub certificate of completion was issued (short courses, ADR-022).
  "certificate_issued",
  // Monthly groups (ADR-025): starting soon, started, nudges, moves. Always emailed.
  "course_group",
]);

// Once-only messages about a learner's monthly group (ADR-025).
export const groupNoticeKind = pgEnum("group_notice_kind", ["starts_soon", "started", "halfway", "week_left"]);
// What a learner can report, and what an edit revision belongs to.
export const commsTarget = pgEnum("comms_target", [
  "discussion_post",
  "direct_message",
]);
export const reportReason = pgEnum("report_reason", [
  "offensive",
  "harassment",
  "spam",
  "personal_info",
  "other",
]);
export const reportStatus = pgEnum("report_status", [
  "open",
  "hidden",
  "dismissed",
]);

// Learner display preferences (design.md: A-/A+ text size, Light/Dark/System).
export const textSize = pgEnum("text_size", ["s", "m", "l", "xl"]);
export const themePreference = pgEnum("theme_preference", [
  "system",
  "light",
  "dark",
]);

// QCTO Learner Enrolment and Readiness for EISA (LEISA) submissions
// (docs/lms/compliance/qcto-leisa-mapping.md). The spec asks for an enrolment
// file within 21 days of enrolment and a readiness file 3 months before the EISA.
// Consents recorded in consent_records (append-only).
export const consentKind = pgEnum("consent_kind", [
  "popia_notice",
  "qcto_sharing",
]);

export const qctoSubmissionPurpose = pgEnum("qcto_submission_purpose", [
  "enrolment",
  "eisa_readiness",
]);
export const qctoSubmissionStatus = pgEnum("qcto_submission_status", [
  "draft",
  "generated",
  "submitted",
  "accepted",
  "rejected",
]);
export const qctoRowOutcome = pgEnum("qcto_row_outcome", [
  "pending",
  "accepted",
  "rejected",
]);

/**
 * Digital library items (design.md §14, 2026-12-15): an uploaded file
 * ("document"), a web link, or a YouTube/Vimeo video played in the page.
 */
export const libraryResourceKind = pgEnum("library_resource_kind", [
  "link",
  "document",
  "video",
]);

/** How a learner opened a library item (usage counts for staff, Form 5 4.2.7). */
export const libraryOpenKind = pgEnum("library_open_kind", [
  "view",
  "download",
  "play",
  "link",
]);

// Practical briefs: learners submit evidence, or an assessor observes on an assessment day.
export const briefMode = pgEnum("brief_mode", ["submission", "observed"]);
export const submissionStatus = pgEnum("submission_status", [
  "draft",
  "submitted",
]);
export const evidenceKind = pgEnum("evidence_kind", ["file", "link"]);
export const evidenceSource = pgEnum("evidence_source", ["learner", "assessor"]);
// Virus-scan hook. "not_scanned" = no scanner configured (placeholder).
export const scanStatus = pgEnum("scan_status", [
  "not_scanned",
  "pending",
  "clean",
  "infected",
]);

// Form 5 readiness and backups (design.md §14, 2026-11-09).
export const backupRunKind = pgEnum("backup_run_kind", ["backup", "restore_test", "prune"]);
export const backupRunStatus = pgEnum("backup_run_status", ["ok", "failed"]);

// Content approval (ADR-019): assessor approval, then moderator approval, before
// a question version, section text or practical brief can reach learners.
export const approvalTarget = pgEnum("approval_target", [
  "question_version",
  "content_item",
  "practical_brief",
]);
export const approvalStage = pgEnum("approval_stage", ["assessor", "moderator"]);
export const approvalOutcome = pgEnum("approval_outcome", [
  "approved",
  "changes_requested",
]);

// Review flags: items a subject-matter reviewer must check (staff only, never learners).
export const reviewFlagTarget = pgEnum("review_flag_target", [
  "qualification",
  "module",
  "section",
  "question",
  "practical_brief",
]);
export const reviewFlagSource = pgEnum("review_flag_source", [
  "inline_comment",
  "added_log",
]);
export const reviewFlagStatus = pgEnum("review_flag_status", ["open", "resolved"]);

// Optional scripts for audio and video production; never the learner's text.
export const mediaScriptKind = pgEnum("media_script_kind", ["audio", "video"]);

// Narration generated from a section's audio script (ElevenLabs text-to-speech).
export const sectionAudioStatus = pgEnum("section_audio_status", [
  "pending",
  "ready",
  "failed",
]);

// Buying courses with Paystack (docs/lms/bundles-and-payments.md, ADR-024).
// pending: waiting for Paystack's webhook. paid: the webhook (confirmed by
// Paystack's verify call) paid it and the order was fulfilled. failed /
// cancelled: never paid ("failed" was only set by PayFast, before
// 2026-12-14). refunded: refunded in Paystack and marked here by an SDP admin.
export const orderStatus = pgEnum("order_status", [
  "pending",
  "paid",
  "failed",
  "cancelled",
  "refunded",
]);
// course: a course bought on its own. bundle: a course bought as part of a
// bundle (order_lines.bundle_id says which; phase 2, 2026-12-13).
export const orderLineKind = pgEnum("order_line_kind", ["course", "bundle"]);
// unclaimed: bought for someone who hasn't claimed it yet (phase 3).
// claimed: has a holder, not yet in a cohort. placed: enrolled.
export const seatStatus = pgEnum("seat_status", [
  "unclaimed",
  "claimed",
  "placed",
  "withdrawn",
]);
