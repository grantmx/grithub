/**
 * Route access rules — pure functions shared by the proxy (proxy.ts) and the
 * server-action guards, so both enforce exactly the same policy.
 * Source: docs/lms/roles.md.
 */

export type StaffRole =
  | "facilitator"
  | "assessor"
  | "moderator"
  | "sdp_admin"
  | "external_evaluator"
  // Course publishing only (design.md §14, 2026-12-05): import, edit lesson
  // text and questions, review notes, both approval stages, publish. Never
  // learner marking, moderation or evidence. Granted by the database owner only.
  | "super_admin";

/** Roles that must have at least one active passkey to reach their screens. */
export const STEP_UP_ROLES: readonly StaffRole[] = [
  "assessor",
  "moderator",
  "sdp_admin",
  "super_admin",
];

/**
 * Course preview (design.md §14, 2026-12-06): walk through a course as a
 * learner would, without enrolling. Nothing is saved.
 */
export const PREVIEW_ROLES: readonly StaffRole[] = [
  "super_admin",
  "sdp_admin",
  "assessor",
  "moderator",
];

export type AccessContext = {
  userId: string;
  sessionId: string;
  status: "invited" | "active" | "suspended";
  /**
   * First-time setup done: current POPIA notice accepted and, for learners,
   * current QCTO sharing consent and a confirmed QCTO profile (setupState.ts).
   */
  setupComplete: boolean;
  roles: ReadonlySet<StaffRole>;
  activePasskeys: number;
};

export type Requirement =
  | { kind: "public" }
  | { kind: "user"; allowDuringSetup?: boolean }
  | { kind: "roles"; anyOf: readonly StaffRole[]; stepUp: boolean };

export type Decision =
  | { result: "allow" }
  | { result: "signin" }
  | { result: "setup" }
  | { result: "forbidden"; reason: "missing_role" }
  | { result: "stepup"; reason: "passkey_required" };

const PUBLIC_PATHS: RegExp[] = [
  /^\/signin(\/.*)?$/,
  // Open sign-up for short courses (ADR-022).
  /^\/signup(\/check-email)?$/,
  // Public certificate check from the QR code (ADR-022); never shows the ID number.
  /^\/verify\/[A-Za-z0-9-]{1,40}$/,
  /^\/auth\/link\/[^/]+$/,
  /^\/setup\/[^/]+$/, // invitation landing (token in path)
  /^\/forbidden$/,
  /^\/api\/health$/,
  // Vercel Cron: authenticated by CRON_SECRET inside each handler.
  /^\/api\/cron\/(weekly-digest|nightly-backup|section-audio|orders|library-thumbnails|monthly-groups|practice-purge)$/,
  // Practice endpoint for the HTML Programmer practicals (ADR-027): public and
  // cross-origin by design, so learners can call it from pages they build.
  // It reads no session and no LMS data, and is off unless
  // PRACTICE_ENDPOINT_ENABLED is "true" (lib/practice/handler.ts).
  /^\/api\/practice(\/.*)?$/,
  // Paystack webhook, server to server (ADR-024): checked by signature, source
  // address and order, then Paystack's verify call, in lib/server/orders.ts.
  /^\/api\/paystack\/webhook$/,
  // Course cover images (ADR-023): public for published courses; the route
  // shows drafts only to publishers and 404s everything else.
  /^\/learn\/courses\/[^/]+\/cover$/,
  // Fundisa's course welcome (design.md §14, 2026-12-13): like the cover,
  // public for published courses; drafts only for people who preview courses.
  /^\/learn\/courses\/[^/]+\/welcome$/,
  // Course pages and syllabi (ADR-023): public for published courses; the
  // page shows drafts only to publishers and 404s everything else.
  /^\/learn\/courses\/[^/]+(\/syllabus)?$/,
  // The Library (design.md §14, 2026-12-16): public, so item pages can be
  // shared. Unpublished items are 404 except for library managers; files open
  // through 5-minute signed links, each open counted (visitors with no user).
  /^\/library(\/[^/]+(\/(view|download|open|thumbnail))?)?$/,
  // Bundle pages and covers (design.md §14, 2026-12-13): public while on
  // sale; the page and the cover show anything else to SDP admins only.
  // Under /learn/courses/bundles since 2026-12-16.
  /^\/learn\/courses\/bundles\/[^/]+(\/cover)?$/,
  // The course catalogue and the bundle list (design.md §14, 2026-12-15;
  // at /learn/courses since 2026-12-16, was /learn/browse): public, like the
  // course pages; signed-out visitors see published courses and bundles only.
  /^\/learn\/courses(\/bundles)?$/,
  // The public course feed for the marketing site's program cards
  // (2026-12-16): published courses only, the signed-out catalogue view.
  /^\/api\/public\/courses$/,
  // A claim link for a place someone bought you (design.md §14, 2026-12-13):
  // the token is the secret; claiming needs the invited email's account
  // (lib/server/claims.ts).
  /^\/claim\/[A-Za-z0-9_-]{20,100}$/,
];

export function requirementFor(pathname: string): Requirement {
  if (PUBLIC_PATHS.some((re) => re.test(pathname))) return { kind: "public" };
  if (pathname === "/setup") return { kind: "user", allowDuringSetup: true };
  // Stats SA area type-ahead: used by the profile step during setup.
  if (pathname === "/api/qcto/areas")
    return { kind: "user", allowDuringSetup: true };

  // Fundisa's welcome clip (design.md §14, 2026-12-10): a static file in
  // public/, for anyone signed in (it plays on the course home page).
  if (pathname === "/audio/fundisa-intro.mp3") return { kind: "user" };

  // Learner guide direct upload token (Form 5 dashboard, design.md §14, 2026-11-09).
  if (pathname === "/api/compliance/guide-upload") {
    return { kind: "roles", anyOf: ["sdp_admin"], stepUp: true };
  }
  // Manual Form 5 document file direct upload token (2026-12-22): same rule as the guide.
  if (pathname === "/api/compliance/document-upload") {
    return { kind: "roles", anyOf: ["sdp_admin"], stepUp: true };
  }
  // Import a course: the streaming check/import endpoint (design.md §14,
  // 2026-12-05). Admins only since 2026-12-08; staff review, they don't import.
  if (pathname === "/api/content-import") {
    return { kind: "roles", anyOf: ["sdp_admin", "super_admin"], stepUp: true };
  }
  // Admin → Courses: save a course's cover, overview and price (ADR-023).
  if (pathname === "/api/admin/course-page") {
    return { kind: "roles", anyOf: ["sdp_admin", "super_admin"], stepUp: true };
  }
  // Admin → Courses → Bundles (design.md §14, 2026-12-13): SDP admins only,
  // never super admins (they publish course content, not what is sold). The
  // edit page's save endpoint takes the cover upload.
  if (pathname === "/admin/courses/bundles" || pathname.startsWith("/admin/courses/bundles/") || pathname === "/api/admin/bundle") {
    return { kind: "roles", anyOf: ["sdp_admin"], stepUp: true };
  }
  // Admin → Courses list (publish, unpublish, topics): SDP admins and super
  // admins. A course's interested-learner list stays SDP admin only.
  if (pathname === "/admin/courses") {
    return { kind: "roles", anyOf: ["sdp_admin", "super_admin"], stepUp: true };
  }
  // One course's edit page: topic, description, publish, cover, overview and
  // price (design.md §14, 2026-12-06). Same people as the list.
  if (/^\/admin\/courses\/[^/]+\/edit$/.test(pathname)) {
    return { kind: "roles", anyOf: ["sdp_admin", "super_admin"], stepUp: true };
  }
  // Digital library (design.md §14, 2026-12-15): managed by facilitators, SDP
  // admins and super admins; Admin → Library for admins, Staff → Library for
  // facilitators (the same page). The upload endpoint gives a client-upload token.
  if (pathname === "/admin/library") {
    return { kind: "roles", anyOf: ["sdp_admin", "super_admin"], stepUp: true };
  }
  if (pathname === "/staff/library" || pathname === "/api/library/upload") {
    return { kind: "roles", anyOf: ["facilitator", "sdp_admin", "super_admin"], stepUp: true };
  }
  // Course preview: lessons, checks and the final exam without enrolling;
  // nothing is saved (design.md §14, 2026-12-06).
  if (pathname === "/preview" || pathname.startsWith("/preview/")) {
    return { kind: "roles", anyOf: PREVIEW_ROLES, stepUp: true };
  }
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return { kind: "roles", anyOf: ["sdp_admin"], stepUp: true };
  }
  const under = (base: string) =>
    pathname === base || pathname.startsWith(`${base}/`);
  if (under("/staff/marking")) {
    return { kind: "roles", anyOf: ["assessor"], stepUp: true };
  }
  // Paper replay and PDF (answer keys), and practical evidence: never facilitators or admins.
  if (under("/staff/attempts") || under("/staff/submissions")) {
    return {
      kind: "roles",
      anyOf: ["assessor", "moderator", "external_evaluator"],
      stepUp: true,
    };
  }
  // Question analytics (answer keys): assessors and moderators (read-only).
  if (under("/staff/analytics")) {
    return { kind: "roles", anyOf: ["assessor", "moderator"], stepUp: true };
  }
  // Retiring and versioning questions: assessors (and super admins, 2026-12-05).
  // Moderators never edit question versions (design.md §14, 2026-11-08).
  if (under("/staff/questions")) {
    return { kind: "roles", anyOf: ["assessor", "super_admin"], stepUp: true };
  }
  // Content review (design.md §14, 2026-12-03): the lesson-text editor is for
  // assessors; the review pages for assessors, moderators and SDP admins (read-only).
  if (under("/staff/content-review/text")) {
    return { kind: "roles", anyOf: ["assessor", "super_admin"], stepUp: true };
  }
  // Brief wording editor (2026-12-09): assessors and SDP admins, not moderators.
  if (/^\/staff\/content-review\/brief\/[^/]+\/edit$/.test(pathname)) {
    return { kind: "roles", anyOf: ["assessor", "sdp_admin", "super_admin"], stepUp: true };
  }
  // Import a course (design.md §14, 2026-12-08): SDP admins and super admins
  // only. Assessors and moderators still review and preview courses.
  if (under("/staff/content-import")) {
    return { kind: "roles", anyOf: ["sdp_admin", "super_admin"], stepUp: true };
  }
  if (under("/staff/content-review")) {
    return { kind: "roles", anyOf: ["assessor", "moderator", "sdp_admin", "super_admin"], stepUp: true };
  }
  // Moderation outcomes on my decisions; Actions done.
  if (under("/staff/moderation-feedback")) {
    return { kind: "roles", anyOf: ["assessor"], stepUp: true };
  }
  // Read-only question banks, formatives and section checks (Form 5 4.2.5).
  if (under("/staff/materials")) {
    return { kind: "roles", anyOf: ["moderator"], stepUp: true };
  }
  if (under("/staff/appeals")) {
    return { kind: "roles", anyOf: ["moderator"], stepUp: true };
  }
  // Assessment-day register: attendance and ID checks (opening papers needs an assessor).
  if (under("/staff/assessment-days")) {
    return {
      kind: "roles",
      anyOf: ["facilitator", "assessor", "sdp_admin"],
      stepUp: false,
    };
  }
  if (
    pathname === "/staff/moderation" ||
    pathname.startsWith("/staff/moderation/")
  ) {
    return { kind: "roles", anyOf: ["moderator"], stepUp: true };
  }
  // Communication and support (design.md §14, 2026-11-08): facilitators and
  // SDP admins. Direct messages: facilitators and assessors (their own
  // conversations only); SDP admins never read them outside the audited log export.
  if (
    under("/staff/announcements") ||
    under("/staff/discussions") ||
    under("/staff/tickets") ||
    under("/staff/reports") ||
    under("/staff/sessions") ||
    under("/staff/section-notes")
  ) {
    return { kind: "roles", anyOf: ["facilitator", "sdp_admin"], stepUp: false };
  }
  // My learners (design.md §14, 2026-12-08): learners in the cohorts a staff
  // member works with; each list is scoped in lib/server/myLearners.ts.
  if (under("/staff/learners")) {
    return {
      kind: "roles",
      anyOf: ["facilitator", "assessor", "moderator", "sdp_admin"],
      stepUp: false,
    };
  }
  if (under("/staff/messages")) {
    return { kind: "roles", anyOf: ["facilitator", "assessor"], stepUp: false };
  }
  if (
    pathname === "/staff/progress" ||
    pathname.startsWith("/staff/progress/")
  ) {
    // Learner progress reports: facilitators (own cohorts) and SDP admins.
    return {
      kind: "roles",
      anyOf: ["facilitator", "sdp_admin"],
      stepUp: false,
    };
  }
  if (
    pathname === "/staff/evidence" ||
    pathname.startsWith("/staff/evidence/")
  ) {
    return {
      kind: "roles",
      anyOf: ["external_evaluator", "sdp_admin"],
      stepUp: false,
    };
  }
  if (pathname === "/staff" || pathname.startsWith("/staff/")) {
    return {
      kind: "roles",
      anyOf: ["facilitator", "assessor", "moderator", "sdp_admin", "super_admin"],
      stepUp: false,
    };
  }
  // A buyer's own order (ADR-024): the Paystack hop, the return page and the
  // cancel link. Open during setup, because paying for a first short course
  // makes setup ask for certificate details while the order page is open.
  // Each order is checked against the buyer in lib/server/orders.ts.
  if (/^\/orders\/[^/]+(\/pay|\/cancel)?$/.test(pathname)) {
    return { kind: "user", allowDuringSetup: true };
  }
  // Buying for others (design.md §14, 2026-12-13): the Who page needs a
  // finished account, like Buy; the page after claiming a place someone
  // bought you is open during setup (checked against the claimer).
  if (/^\/checkout\/(course|bundle)\/[^/]+$/.test(pathname)) return { kind: "user" };
  if (/^\/claimed\/[^/]+$/.test(pathname)) return { kind: "user", allowDuringSetup: true };
  // Passkey confirmation after a magic link (design.md 2026-11-11): any
  // signed-in user; it never grants or limits access.
  if (pathname === "/auth/confirm") return { kind: "user" };
  // Learner communication: Messages (announcements, conversations, help),
  // notifications, module discussions, live sessions and email preferences.
  // Signed-in users; each item is checked against the viewer in lib/server/*.
  if (
    under("/messages") ||
    under("/notifications") ||
    under("/learn/discuss") ||
    under("/sessions") ||
    pathname === "/account/notifications"
  ) {
    return { kind: "user" };
  }
  // Learn (design.md §14, 2026-12-13): any signed-in user. The catalogue
  // (/learn/courses) is public since 2026-12-15 (PUBLIC_PATHS above).
  if (pathname === "/learn") return { kind: "user" };
  // Learner guide download (2026-12-23): /learn/guide/:qualificationId. Any signed-in user;
  // the handler checks the learner is enrolled in that programme.
  // Profile (design.md §14, 2026-11-14): the signed-in user's own details,
  // email preferences and passkeys. Replaces /more.
  if (pathname === "/profile") {
    return { kind: "user" };
  }
  return { kind: "user" };
}

export function decide(
  requirement: Requirement,
  ctx: AccessContext | null,
): Decision {
  if (requirement.kind === "public") return { result: "allow" };
  if (!ctx || ctx.status === "suspended") return { result: "signin" };

  const allowDuringSetup =
    requirement.kind === "user" && requirement.allowDuringSetup;
  if (!ctx.setupComplete && !allowDuringSetup) return { result: "setup" };

  if (requirement.kind === "roles") {
    if (!requirement.anyOf.some((r) => ctx.roles.has(r))) {
      return { result: "forbidden", reason: "missing_role" };
    }
    // Step-up applies to the step-up roles that grant this route (an external
    // evaluator sharing a route with assessors is not asked for a passkey).
    const granting = requirement.anyOf.filter((r) => ctx.roles.has(r));
    if (
      requirement.stepUp &&
      ctx.activePasskeys < 1 &&
      granting.every((r) => STEP_UP_ROLES.includes(r))
    ) {
      return { result: "stepup", reason: "passkey_required" };
    }
  }
  return { result: "allow" };
}

/**
 * Where an emailed sign-in link lands (design.md 2026-11-11):
 * recovery → add a new passkey; setup not finished → /setup;
 * no passkey → ask them to add one (learners may skip);
 * has a passkey → confirm it (anyone may continue without it).
 */
export function afterLinkSignIn(
  method: "magic_link" | "recovery" | "invitation" | "passkey",
  actor: Pick<AccessContext, "setupComplete" | "activePasskeys"> | null,
): string {
  if (method === "recovery") return "/account/passkeys?prompt=recovery";
  if (!actor?.setupComplete) return "/setup";
  return actor.activePasskeys === 0
    ? "/account/passkeys?prompt=1"
    : "/auth/confirm";
}

/** True when the user holds a role whose screens require a passkey. */
export function needsPasskey(roles: ReadonlySet<StaffRole>): boolean {
  return STEP_UP_ROLES.some((r) => roles.has(r));
}

/** Only allow same-site relative redirects (prevents open redirects). */
export function safeNext(
  next: string | null | undefined,
  fallback = "/",
): string {
  if (
    !next ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.startsWith("/\\")
  ) {
    return fallback;
  }
  return next;
}
