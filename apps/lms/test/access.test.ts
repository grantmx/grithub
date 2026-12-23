import { describe, expect, it } from "vitest";
import {
  type AccessContext,
  type StaffRole,
  afterLinkSignIn,
  decide,
  requirementFor,
  safeNext,
} from "@/lib/access";

const ctx = (
  roles: StaffRole[],
  extra: Partial<AccessContext> = {},
): AccessContext => ({
  userId: "u",
  sessionId: "s",
  status: "active",
  setupComplete: true,
  roles: new Set(roles),
  activePasskeys: 1,
  ...extra,
});

const ROUTES = [
  "/",
  "/learn",
  "/learn/courses",
  "/staff",
  "/staff/marking",
  "/staff/moderation",
  "/staff/evidence",
  "/admin",
  "/admin/people",
  "/library",
  "/more",
  "/profile",
  "/learn/section/abc",
  "/learn/guide/q1",
  "/staff/progress",
  "/learn/assessment/s1",
  "/learn/attempt/a1",
  "/staff/marking/a1",
  "/staff/attempts/a1",
  "/staff/attempts/a1/pdf",
  "/staff/analytics",
  "/staff/questions/q1",
  "/staff/appeals",
  "/staff/assessment-days",
  "/staff/assessment-days/d1",
  "/staff/moderation/b1",
  "/admin/assessments",
  "/admin/assessments/coverage",
  "/learn/practical/s1",
  "/evidence/e1",
  "/audio/fundisa-intro.mp3",
  "/api/evidence/upload",
  "/staff/marking/practical/x1",
  "/staff/submissions/x1",
  "/admin/practical",
  "/admin/practical/b1",
  "/admin/courses",
  "/admin/courses/q1",
  "/admin/courses/q1/edit",
  "/api/admin/course-page",
  "/account/profile",
  "/admin/people/u1/profile",
  "/api/qcto/areas",
  "/staff/moderation/b1/item/a1",
  "/staff/moderation/b1/report/pdf",
  "/staff/moderation-feedback",
  "/staff/materials",
  "/staff/materials/banks/k1",
] as const;
type Route = (typeof ROUTES)[number];

// Expected result per role (all with a passkey and setup complete).
const MATRIX: Record<string, Record<Route, "allow" | "forbidden">> = {
  learner: {
    "/staff/moderation/b1/item/a1": "forbidden",
    "/staff/moderation/b1/report/pdf": "forbidden",
    "/staff/moderation-feedback": "forbidden",
    "/staff/materials": "forbidden",
    "/staff/materials/banks/k1": "forbidden",
    "/learn/practical/s1": "allow",
    "/evidence/e1": "allow",
    "/audio/fundisa-intro.mp3": "allow",
    "/api/evidence/upload": "allow",
    "/staff/marking/practical/x1": "forbidden",
    "/staff/submissions/x1": "forbidden",
    "/admin/practical": "forbidden",
    "/admin/courses": "forbidden",
    "/admin/courses/q1": "forbidden",
    "/admin/courses/q1/edit": "forbidden",
    "/api/admin/course-page": "forbidden",
    "/admin/practical/b1": "forbidden",
    "/account/profile": "allow",
    "/admin/people/u1/profile": "forbidden",
    "/api/qcto/areas": "allow",
    "/learn/assessment/s1": "allow",
    "/learn/attempt/a1": "allow",
    "/staff/marking/a1": "forbidden",
    "/staff/attempts/a1": "forbidden",
    "/staff/attempts/a1/pdf": "forbidden",
    "/staff/analytics": "forbidden",
    "/staff/questions/q1": "forbidden",
    "/staff/appeals": "forbidden",
    "/staff/assessment-days": "forbidden",
    "/staff/assessment-days/d1": "forbidden",
    "/staff/moderation/b1": "forbidden",
    "/admin/assessments": "forbidden",
    "/admin/assessments/coverage": "forbidden",
    "/library": "allow",
    "/more": "allow",
    "/profile": "allow",
    "/learn/section/abc": "allow",
    "/learn/guide/q1": "allow",
    "/staff/progress": "forbidden",
    "/": "allow",
    "/learn": "allow",
    "/learn/courses": "allow",
    "/staff": "forbidden",
    "/staff/marking": "forbidden",
    "/staff/moderation": "forbidden",
    "/staff/evidence": "forbidden",
    "/admin": "forbidden",
    "/admin/people": "forbidden",
  },
  facilitator: {
    "/staff/moderation/b1/item/a1": "forbidden",
    "/staff/moderation/b1/report/pdf": "forbidden",
    "/staff/moderation-feedback": "forbidden",
    "/staff/materials": "forbidden",
    "/staff/materials/banks/k1": "forbidden",
    "/learn/practical/s1": "allow",
    "/evidence/e1": "allow",
    "/audio/fundisa-intro.mp3": "allow",
    "/api/evidence/upload": "allow",
    "/staff/marking/practical/x1": "forbidden",
    "/staff/submissions/x1": "forbidden",
    "/admin/practical": "forbidden",
    "/admin/courses": "forbidden",
    "/admin/courses/q1": "forbidden",
    "/admin/courses/q1/edit": "forbidden",
    "/api/admin/course-page": "forbidden",
    "/admin/practical/b1": "forbidden",
    "/account/profile": "allow",
    "/admin/people/u1/profile": "forbidden",
    "/api/qcto/areas": "allow",
    "/learn/assessment/s1": "allow",
    "/learn/attempt/a1": "allow",
    "/staff/marking/a1": "forbidden",
    "/staff/attempts/a1": "forbidden",
    "/staff/attempts/a1/pdf": "forbidden",
    "/staff/analytics": "forbidden",
    "/staff/questions/q1": "forbidden",
    "/staff/appeals": "forbidden",
    "/staff/assessment-days": "allow",
    "/staff/assessment-days/d1": "allow",
    "/staff/moderation/b1": "forbidden",
    "/admin/assessments": "forbidden",
    "/admin/assessments/coverage": "forbidden",
    "/library": "allow",
    "/more": "allow",
    "/profile": "allow",
    "/learn/section/abc": "allow",
    "/learn/guide/q1": "allow",
    "/staff/progress": "allow",
    "/": "allow",
    "/learn": "allow",
    "/learn/courses": "allow",
    "/staff": "allow",
    "/staff/marking": "forbidden",
    "/staff/moderation": "forbidden",
    "/staff/evidence": "forbidden",
    "/admin": "forbidden",
    "/admin/people": "forbidden",
  },
  assessor: {
    "/staff/moderation/b1/item/a1": "forbidden",
    "/staff/moderation/b1/report/pdf": "forbidden",
    "/staff/moderation-feedback": "allow",
    "/staff/materials": "forbidden",
    "/staff/materials/banks/k1": "forbidden",
    "/learn/practical/s1": "allow",
    "/evidence/e1": "allow",
    "/audio/fundisa-intro.mp3": "allow",
    "/api/evidence/upload": "allow",
    "/staff/marking/practical/x1": "allow",
    "/staff/submissions/x1": "allow",
    "/admin/practical": "forbidden",
    "/admin/courses": "forbidden",
    "/admin/courses/q1": "forbidden",
    "/admin/courses/q1/edit": "forbidden",
    "/api/admin/course-page": "forbidden",
    "/admin/practical/b1": "forbidden",
    "/account/profile": "allow",
    "/admin/people/u1/profile": "forbidden",
    "/api/qcto/areas": "allow",
    "/learn/assessment/s1": "allow",
    "/learn/attempt/a1": "allow",
    "/staff/marking/a1": "allow",
    "/staff/attempts/a1": "allow",
    "/staff/attempts/a1/pdf": "allow",
    "/staff/analytics": "allow",
    "/staff/questions/q1": "allow",
    "/staff/appeals": "forbidden",
    "/staff/assessment-days": "allow",
    "/staff/assessment-days/d1": "allow",
    "/staff/moderation/b1": "forbidden",
    "/admin/assessments": "forbidden",
    "/admin/assessments/coverage": "forbidden",
    "/library": "allow",
    "/more": "allow",
    "/profile": "allow",
    "/learn/section/abc": "allow",
    "/learn/guide/q1": "allow",
    "/staff/progress": "forbidden",
    "/": "allow",
    "/learn": "allow",
    "/learn/courses": "allow",
    "/staff": "allow",
    "/staff/marking": "allow",
    "/staff/moderation": "forbidden",
    "/staff/evidence": "forbidden",
    "/admin": "forbidden",
    "/admin/people": "forbidden",
  },
  moderator: {
    "/staff/moderation/b1/item/a1": "allow",
    "/staff/moderation/b1/report/pdf": "allow",
    "/staff/moderation-feedback": "forbidden",
    "/staff/materials": "allow",
    "/staff/materials/banks/k1": "allow",
    "/learn/practical/s1": "allow",
    "/evidence/e1": "allow",
    "/audio/fundisa-intro.mp3": "allow",
    "/api/evidence/upload": "allow",
    "/staff/marking/practical/x1": "forbidden",
    "/staff/submissions/x1": "allow",
    "/admin/practical": "forbidden",
    "/admin/courses": "forbidden",
    "/admin/courses/q1": "forbidden",
    "/admin/courses/q1/edit": "forbidden",
    "/api/admin/course-page": "forbidden",
    "/admin/practical/b1": "forbidden",
    "/account/profile": "allow",
    "/admin/people/u1/profile": "forbidden",
    "/api/qcto/areas": "allow",
    "/learn/assessment/s1": "allow",
    "/learn/attempt/a1": "allow",
    "/staff/marking/a1": "forbidden",
    "/staff/attempts/a1": "allow",
    "/staff/attempts/a1/pdf": "allow",
    "/staff/analytics": "allow",
    "/staff/questions/q1": "forbidden",
    "/staff/appeals": "allow",
    "/staff/assessment-days": "forbidden",
    "/staff/assessment-days/d1": "forbidden",
    "/staff/moderation/b1": "allow",
    "/admin/assessments": "forbidden",
    "/admin/assessments/coverage": "forbidden",
    "/library": "allow",
    "/more": "allow",
    "/profile": "allow",
    "/learn/section/abc": "allow",
    "/learn/guide/q1": "allow",
    "/staff/progress": "forbidden",
    "/": "allow",
    "/learn": "allow",
    "/learn/courses": "allow",
    "/staff": "allow",
    "/staff/marking": "forbidden",
    "/staff/moderation": "allow",
    "/staff/evidence": "forbidden",
    "/admin": "forbidden",
    "/admin/people": "forbidden",
  },
  sdp_admin: {
    "/staff/moderation/b1/item/a1": "forbidden",
    "/staff/moderation/b1/report/pdf": "forbidden",
    "/staff/moderation-feedback": "forbidden",
    "/staff/materials": "forbidden",
    "/staff/materials/banks/k1": "forbidden",
    "/learn/practical/s1": "allow",
    "/evidence/e1": "allow",
    "/audio/fundisa-intro.mp3": "allow",
    "/api/evidence/upload": "allow",
    "/staff/marking/practical/x1": "forbidden",
    "/staff/submissions/x1": "forbidden",
    "/admin/practical": "allow",
    "/admin/courses": "allow",
    "/admin/courses/q1": "allow",
    "/admin/courses/q1/edit": "allow",
    "/api/admin/course-page": "allow",
    "/admin/practical/b1": "allow",
    "/account/profile": "allow",
    "/admin/people/u1/profile": "allow",
    "/api/qcto/areas": "allow",
    "/learn/assessment/s1": "allow",
    "/learn/attempt/a1": "allow",
    "/staff/marking/a1": "forbidden",
    "/staff/attempts/a1": "forbidden",
    "/staff/attempts/a1/pdf": "forbidden",
    "/staff/analytics": "forbidden",
    "/staff/questions/q1": "forbidden",
    "/staff/appeals": "forbidden",
    "/staff/assessment-days": "allow",
    "/staff/assessment-days/d1": "allow",
    "/staff/moderation/b1": "forbidden",
    "/admin/assessments": "allow",
    "/admin/assessments/coverage": "allow",
    "/library": "allow",
    "/more": "allow",
    "/profile": "allow",
    "/learn/section/abc": "allow",
    "/learn/guide/q1": "allow",
    "/staff/progress": "allow",
    "/": "allow",
    "/learn": "allow",
    "/learn/courses": "allow",
    "/staff": "allow",
    "/staff/marking": "forbidden",
    "/staff/moderation": "forbidden",
    "/staff/evidence": "allow",
    "/admin": "allow",
    "/admin/people": "allow",
  },
  external_evaluator: {
    "/staff/moderation/b1/item/a1": "forbidden",
    "/staff/moderation/b1/report/pdf": "forbidden",
    "/staff/moderation-feedback": "forbidden",
    "/staff/materials": "forbidden",
    "/staff/materials/banks/k1": "forbidden",
    "/learn/practical/s1": "allow",
    "/evidence/e1": "allow",
    "/audio/fundisa-intro.mp3": "allow",
    "/api/evidence/upload": "allow",
    "/staff/marking/practical/x1": "forbidden",
    "/staff/submissions/x1": "allow",
    "/admin/practical": "forbidden",
    "/admin/courses": "forbidden",
    "/admin/courses/q1": "forbidden",
    "/admin/courses/q1/edit": "forbidden",
    "/api/admin/course-page": "forbidden",
    "/admin/practical/b1": "forbidden",
    "/account/profile": "allow",
    "/admin/people/u1/profile": "forbidden",
    "/api/qcto/areas": "allow",
    "/learn/assessment/s1": "allow",
    "/learn/attempt/a1": "allow",
    "/staff/marking/a1": "forbidden",
    "/staff/attempts/a1": "allow",
    "/staff/attempts/a1/pdf": "allow",
    "/staff/analytics": "forbidden",
    "/staff/questions/q1": "forbidden",
    "/staff/appeals": "forbidden",
    "/staff/assessment-days": "forbidden",
    "/staff/assessment-days/d1": "forbidden",
    "/staff/moderation/b1": "forbidden",
    "/admin/assessments": "forbidden",
    "/admin/assessments/coverage": "forbidden",
    "/library": "allow",
    "/more": "allow",
    "/profile": "allow",
    "/learn/section/abc": "allow",
    "/learn/guide/q1": "allow",
    "/staff/progress": "forbidden",
    "/": "allow",
    "/learn": "allow",
    "/learn/courses": "allow",
    "/staff": "forbidden",
    "/staff/marking": "forbidden",
    "/staff/moderation": "forbidden",
    "/staff/evidence": "allow",
    "/admin": "forbidden",
    "/admin/people": "forbidden",
  },
};

// Super admin (design.md §14, 2026-12-05): course publishing only. Same as a
// learner everywhere except the Staff area home, question editing and Admin →
// Courses; never marking, moderation, evidence or other admin screens.
MATRIX.super_admin = {
  ...MATRIX.learner!,
  "/staff": "allow",
  "/staff/questions/q1": "allow",
  "/admin/courses": "allow",
  "/admin/courses/q1/edit": "allow",
  "/api/admin/course-page": "allow",
};

describe("route access per role", () => {
  for (const [role, expected] of Object.entries(MATRIX)) {
    for (const route of ROUTES) {
      it(`${role} → ${route}: ${expected[route]}`, () => {
        const roles = role === "learner" ? [] : [role as StaffRole];
        expect(decide(requirementFor(route), ctx(roles)).result).toBe(
          expected[route],
        );
      });
    }
  }

  it("public routes need no session", () => {
    for (const p of [
      "/signin",
      "/signin/check-email",
      "/signin/help",
      "/signup",
      "/signup/check-email",
      "/verify/GH-2027-000123",
      "/auth/link/abc",
      "/setup/abc",
      "/api/health",
      "/forbidden",
      "/learn/courses/q1/cover",
      "/learn/courses/q1/welcome",
      "/learn/courses/q1",
      "/learn/courses/q1/syllabus",
      "/learn/courses",
      "/learn/courses/bundles",
      "/api/public/courses",
      "/api/practice",
      "/api/practice/post",
      "/api/practice/orders/3",
    ]) {
      expect(decide(requirementFor(p), null).result).toBe("allow");
    }
  });

  it("protected routes send anonymous visitors to sign in", () => {
    // Browse is public since 2026-12-15 (checked in "public routes need no
    // session"); the Library since 2026-12-16 (checked in "library routes per role").
    for (const p of ROUTES.filter((r) => r !== "/learn/courses" && r !== "/library"))
      expect(decide(requirementFor(p), null).result).toBe("signin");
  });

  it("certificates (ADR-022): signed-in users only; the PDF and the page check ownership themselves", () => {
    for (const p of ["/certificates/GH-2027-000123", "/certificates/GH-2027-000123/pdf"]) {
      expect(decide(requirementFor(p), null).result).toBe("signin");
      expect(decide(requirementFor(p), ctx([])).result).toBe("allow");
    }
    // The public check accepts certificate-like numbers only.
    expect(decide(requirementFor("/verify/../admin"), null).result).toBe("signin");
  });

  it("Admin → Certificates and the signature preview: SDP admins with a passkey only", () => {
    for (const p of ["/admin/certificates", "/admin/certificates/signature"]) {
      expect(decide(requirementFor(p), ctx(["sdp_admin"])).result).toBe("allow");
      expect(decide(requirementFor(p), ctx(["assessor"])).result).toBe("forbidden");
      expect(decide(requirementFor(p), ctx(["super_admin"])).result).toBe("forbidden");
    }
  });

  it("deactivated users are treated as signed out", () => {
    expect(
      decide(requirementFor("/"), ctx([], { status: "suspended" })).result,
    ).toBe("signin");
  });

  it("users who have not finished setup go to /setup (except /setup itself)", () => {
    const pending = ctx(["sdp_admin"], {
      setupComplete: false,
      status: "invited",
    });
    expect(decide(requirementFor("/admin"), pending).result).toBe("setup");
    expect(decide(requirementFor("/"), pending).result).toBe("setup");
    expect(decide(requirementFor("/setup"), pending).result).toBe("allow");
    // The profile step's Stats SA area search runs during setup.
    expect(decide(requirementFor("/api/qcto/areas"), pending).result).toBe(
      "allow",
    );
    expect(decide(requirementFor("/account/profile"), pending).result).toBe(
      "setup",
    );
  });
});

describe("step-up: marking, moderation and admin need a passkey", () => {
  it.each([
    ["assessor", "/staff/marking"],
    ["moderator", "/staff/moderation"],
    ["sdp_admin", "/admin"],
    ["sdp_admin", "/admin/people"],
    ["assessor", "/staff/attempts/a1"],
    ["moderator", "/staff/appeals"],
    ["assessor", "/staff/analytics"],
    ["sdp_admin", "/admin/assessments"],
    ["moderator", "/staff/submissions/x1"],
    ["assessor", "/staff/marking/practical/x1"],
    ["moderator", "/staff/moderation/b1/item/a1"],
    ["moderator", "/staff/materials"],
    ["assessor", "/staff/moderation-feedback"],
    ["assessor", "/staff/questions/q1"],
  ] as const)("%s without a passkey → stepup on %s", (role, route) => {
    expect(
      decide(requirementFor(route), ctx([role], { activePasskeys: 0 })),
    ).toEqual({
      result: "stepup",
      reason: "passkey_required",
    });
  });

  it("does not apply to facilitator or evaluator screens", () => {
    expect(
      decide(
        requirementFor("/staff"),
        ctx(["facilitator"], { activePasskeys: 0 }),
      ).result,
    ).toBe("allow");
    expect(
      decide(
        requirementFor("/staff/evidence"),
        ctx(["external_evaluator"], { activePasskeys: 0 }),
      ).result,
    ).toBe("allow");
  });

  it("lets an external evaluator open a paper replay without a passkey", () => {
    expect(
      decide(
        requirementFor("/staff/attempts/a1"),
        ctx(["external_evaluator"], { activePasskeys: 0 }),
      ).result,
    ).toBe("allow");
  });

  it("does not ask facilitators for a passkey on the assessment-day register", () => {
    expect(
      decide(
        requirementFor("/staff/assessment-days/d1"),
        ctx(["facilitator"], { activePasskeys: 0 }),
      ).result,
    ).toBe("allow");
  });

  it("checks the role before the passkey (no step-up prompt for the wrong role)", () => {
    expect(
      decide(
        requirementFor("/admin"),
        ctx(["facilitator"], { activePasskeys: 0 }),
      ).result,
    ).toBe("forbidden");
  });
});

describe("safeNext", () => {
  it("only allows same-site relative paths", () => {
    expect(safeNext("/admin/people")).toBe("/admin/people");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext(undefined)).toBe("/");
  });
});

// Communication and support routes (design.md §14, 2026-11-08). One row per
// route: the expected result for each role, in this order.
const COMMS_ROLES = ["learner", "facilitator", "assessor", "moderator", "sdp_admin", "external_evaluator"] as const;
const A = "allow" as const;
const F = "forbidden" as const;
const COMMS_MATRIX: [route: string, expected: readonly ("allow" | "forbidden")[]][] = [
  //                                         learner fac assr  mod  admin eval
  ["/messages", [A, A, A, A, A, A]],
  ["/messages/announcements", [A, A, A, A, A, A]],
  ["/messages/announcements/a1", [A, A, A, A, A, A]],
  ["/messages/new", [A, A, A, A, A, A]],
  ["/messages/c/c1", [A, A, A, A, A, A]],
  ["/messages/help/new", [A, A, A, A, A, A]],
  ["/messages/help/t1", [A, A, A, A, A, A]],
  ["/notifications", [A, A, A, A, A, A]],
  ["/notifications/n1", [A, A, A, A, A, A]],
  ["/learn/discuss/m1", [A, A, A, A, A, A]],
  ["/learn/discuss/thread/t1", [A, A, A, A, A, A]],
  ["/sessions/s1", [A, A, A, A, A, A]],
  ["/sessions/s1/ics", [A, A, A, A, A, A]],
  ["/account/notifications", [A, A, A, A, A, A]],
  ["/profile", [A, A, A, A, A, A]],
  ["/staff/announcements", [F, A, F, F, A, F]],
  ["/staff/discussions", [F, A, F, F, A, F]],
  ["/staff/discussions/board", [F, A, F, F, A, F]],
  ["/staff/discussions/thread/t1", [F, A, F, F, A, F]],
  ["/staff/learners", [F, A, A, A, A, F]],
  ["/staff/messages", [F, A, A, F, F, F]],
  ["/staff/messages/new", [F, A, A, F, F, F]],
  ["/staff/messages/c1", [F, A, A, F, F, F]],
  ["/staff/tickets", [F, A, F, F, A, F]],
  ["/staff/tickets/t1", [F, A, F, F, A, F]],
  ["/staff/reports", [F, A, F, F, A, F]],
  ["/staff/sessions", [F, A, F, F, A, F]],
  ["/staff/sessions/s1", [F, A, F, F, A, F]],
  ["/staff/section-notes", [F, A, F, F, A, F]],
  ["/staff/evidence/communication", [F, F, F, F, A, A]],
  ["/staff/evidence/communication/csv", [F, F, F, F, A, A]],
  ["/staff/evidence/communication/pdf", [F, F, F, F, A, A]],
];

describe("communication and support routes per role", () => {
  for (const [route, expected] of COMMS_MATRIX) {
    COMMS_ROLES.forEach((role, i) => {
      it(`${role} → ${route}: ${expected[i]}`, () => {
        const roles = role === "learner" ? [] : [role as StaffRole];
        expect(decide(requirementFor(route), ctx(roles)).result).toBe(expected[i]);
      });
    });
    it(`anonymous → ${route}: signin`, () => {
      expect(decide(requirementFor(route), null).result).toBe("signin");
    });
  }

  it("after an emailed link: recovery, setup, add a passkey, or confirm it", () => {
    const done = { setupComplete: true, activePasskeys: 0 };
    expect(afterLinkSignIn("recovery", null)).toBe("/account/passkeys?prompt=recovery");
    expect(afterLinkSignIn("magic_link", null)).toBe("/setup");
    expect(afterLinkSignIn("magic_link", { ...done, setupComplete: false })).toBe("/setup");
    expect(afterLinkSignIn("magic_link", done)).toBe("/account/passkeys?prompt=1");
    expect(afterLinkSignIn("magic_link", { ...done, activePasskeys: 2 })).toBe("/auth/confirm");
  });

  it("/auth/confirm (passkey after magic link): any signed-in user, anonymous → signin", () => {
    for (const role of COMMS_ROLES) {
      const roles = role === "learner" ? [] : [role as StaffRole];
      expect(decide(requirementFor("/auth/confirm"), ctx(roles)).result).toBe("allow");
    }
    expect(decide(requirementFor("/auth/confirm"), null).result).toBe("signin");
  });

  it("cron endpoints are reachable without a session (the handler checks CRON_SECRET)", () => {
    expect(decide(requirementFor("/api/cron/weekly-digest"), null).result).toBe("allow");
    expect(decide(requirementFor("/api/cron/anything-else"), null).result).toBe("signin");
  });
});

// Form 5 readiness and QCTO panel (design.md §14, 2026-11-09).
const FORM5_MATRIX: [route: string, expected: readonly ("allow" | "forbidden")[]][] = [
  //                                          learner fac assr  mod  admin eval
  ["/admin/form5", [F, F, F, F, A, F]],
  ["/admin/qcto", [F, F, F, F, A, F]],
  // Monthly groups intakes report (ADR-025).
  ["/admin/intakes", [F, F, F, F, A, F]],
  ["/admin/intakes/csv", [F, F, F, F, A, F]],
  ["/api/compliance/guide-upload", [F, F, F, F, A, F]],
  ["/staff/evidence/form5", [F, F, F, F, A, A]],
  ["/staff/evidence/form5/pack", [F, F, F, F, A, A]],
  ["/staff/evidence/form5/guide/q1", [F, F, F, F, A, A]],
  ["/api/compliance/document-upload", [F, F, F, F, A, F]],
  ["/staff/evidence/form5/document/4.1.5", [F, F, F, F, A, A]],
];

describe("Form 5 readiness and QCTO panel routes per role", () => {
  for (const [route, expected] of FORM5_MATRIX) {
    COMMS_ROLES.forEach((role, i) => {
      it(`${role} → ${route}: ${expected[i]}`, () => {
        const roles = role === "learner" ? [] : [role as StaffRole];
        expect(decide(requirementFor(route), ctx(roles)).result).toBe(expected[i]);
      });
    });
  }
  it("admin Form 5 screens need a passkey (step-up)", () => {
    expect(decide(requirementFor("/admin/form5"), ctx(["sdp_admin"], { activePasskeys: 0 })).result).toBe("stepup");
    expect(decide(requirementFor("/api/compliance/guide-upload"), ctx(["sdp_admin"], { activePasskeys: 0 })).result).toBe("stepup");
    expect(decide(requirementFor("/api/compliance/document-upload"), ctx(["sdp_admin"], { activePasskeys: 0 })).result).toBe("stepup");
  });
  it("the nightly backup cron endpoint is reachable without a session (CRON_SECRET checked in the handler)", () => {
    expect(decide(requirementFor("/api/cron/nightly-backup"), null).result).toBe("allow");
  });

  it("the section narration cron endpoint is reachable without a session (CRON_SECRET checked in the handler)", () => {
    expect(decide(requirementFor("/api/cron/section-audio"), null).result).toBe("allow");
    expect(decide(requirementFor("/api/cron/section-audio/extra"), null).result).toBe("signin");
  });

  it("the monthly groups cron endpoint is reachable without a session (CRON_SECRET checked in the handler)", () => {
    expect(decide(requirementFor("/api/cron/monthly-groups"), null).result).toBe("allow");
    expect(decide(requirementFor("/api/cron/monthly-groups/x"), null).result).toBe("signin");
  });
});

// Content review (design.md §14, 2026-12-03).
const CONTENT_REVIEW_MATRIX: [string, ("allow" | "forbidden")[]][] = [
  ["/staff/content-review", [F, F, A, A, A, F]],
  ["/staff/content-review/section/s1", [F, F, A, A, A, F]],
  ["/staff/content-review/topic/m1/KM-02-KT01", [F, F, A, A, A, F]],
  ["/staff/content-review/brief/b1", [F, F, A, A, A, F]],
  ["/staff/content-review/text/c1", [F, F, A, F, F, F]],
  // Brief wording editor: assessors and SDP admins, not moderators (2026-12-09).
  ["/staff/content-review/brief/b1/edit", [F, F, A, F, A, F]],
  // Import a course: SDP admins only (2026-12-08; assessors still review).
  ["/staff/content-import", [F, F, F, F, A, F]],
  ["/api/content-import", [F, F, F, F, A, F]],
];

describe("content review routes per role", () => {
  for (const [route, expected] of CONTENT_REVIEW_MATRIX) {
    COMMS_ROLES.forEach((role, i) => {
      it(`${role} → ${route}: ${expected[i]}`, () => {
        const roles = role === "learner" ? [] : [role as StaffRole];
        expect(decide(requirementFor(route), ctx(roles)).result).toBe(expected[i]);
      });
    });
  }
  it.each([
    "/staff/content-review",
    "/staff/content-review/section/s1",
    "/staff/content-review/text/c1",
    "/staff/content-review/brief/b1/edit",
    "/staff/content-import",
    "/api/content-import",
    "/staff/questions/q1",
    "/admin/courses",
    "/admin/courses/q1/edit",
  ])("super admin → %s: allow, and stepup without a passkey", (route) => {
    expect(decide(requirementFor(route), ctx(["super_admin"])).result).toBe("allow");
    expect(decide(requirementFor(route), ctx(["super_admin"], { activePasskeys: 0 })).result).toBe("stepup");
  });
  it.each([
    "/staff/marking",
    "/staff/moderation",
    "/staff/attempts/a1",
    "/staff/submissions/x1",
    "/staff/analytics",
    "/staff/materials",
    "/staff/appeals",
    "/staff/progress",
    "/staff/evidence",
    "/admin/people",
    "/admin/courses/q1",
    "/admin/form5",
  ])("super admin → %s: forbidden (learner marking, evidence and other admin screens)", (route) => {
    expect(decide(requirementFor(route), ctx(["super_admin"])).result).toBe("forbidden");
  });
  it.each([
    ["assessor", "/staff/content-review"],
    ["moderator", "/staff/content-review/section/s1"],
    ["sdp_admin", "/staff/content-review"],
    ["assessor", "/staff/content-review/text/c1"],
    ["sdp_admin", "/staff/content-import"],
    ["sdp_admin", "/api/content-import"],
  ] as const)("%s without a passkey → stepup on %s", (role, route) => {
    expect(decide(requirementFor(route), ctx([role], { activePasskeys: 0 })).result).toBe("stepup");
  });
});

// Course preview (design.md §14, 2026-12-06): super admins, SDP admins,
// assessors and moderators, with a passkey; never learners, facilitators or
// external evaluators.
const PREVIEW_MATRIX: [string, ("allow" | "forbidden")[]][] = [
  ["/preview/q1", [F, F, A, A, A, F]],
  ["/preview/q1/exam", [F, F, A, A, A, F]],
  ["/preview/section/s1", [F, F, A, A, A, F]],
  ["/preview/guide/q1", [F, F, A, A, A, F]],
];

describe("course preview routes per role", () => {
  for (const [route, expected] of PREVIEW_MATRIX) {
    COMMS_ROLES.forEach((role, i) => {
      it(`${role} → ${route}: ${expected[i]}`, () => {
        const roles = role === "learner" ? [] : [role as StaffRole];
        expect(decide(requirementFor(route), ctx(roles)).result).toBe(expected[i]);
      });
    });
    it(`super admin → ${route}: allow, and stepup without a passkey`, () => {
      expect(decide(requirementFor(route), ctx(["super_admin"])).result).toBe("allow");
      expect(decide(requirementFor(route), ctx(["super_admin"], { activePasskeys: 0 })).result).toBe("stepup");
    });
    it(`anonymous → ${route}: signin`, () => {
      expect(decide(requirementFor(route), null).result).toBe("signin");
    });
  }
});

// Buying courses with Paystack (ADR-024; design.md §14, 2026-12-13).
const ORDER_MATRIX: [string, ("allow" | "forbidden")[]][] = [
  //                       learner fac assr  mod  admin eval
  ["/orders/o1", [A, A, A, A, A, A]],
  ["/orders/o1/pay", [A, A, A, A, A, A]],
  ["/orders/o1/cancel", [A, A, A, A, A, A]],
  ["/admin/orders", [F, F, F, F, A, F]],
  ["/admin/orders/o1", [F, F, F, F, A, F]],
  ["/admin/courses/bundles", [F, F, F, F, A, F]],
  ["/admin/courses/bundles/new", [F, F, F, F, A, F]],
  ["/admin/courses/bundles/b1/edit", [F, F, F, F, A, F]],
  ["/api/admin/bundle", [F, F, F, F, A, F]],
  ["/checkout/course/c1", [A, A, A, A, A, A]],
  ["/checkout/bundle/b1", [A, A, A, A, A, A]],
  ["/claimed/r1", [A, A, A, A, A, A]],
];

describe("order routes per role", () => {
  for (const [route, expected] of ORDER_MATRIX) {
    COMMS_ROLES.forEach((role, i) => {
      it(`${role} → ${route}: ${expected[i]}`, () => {
        const roles = role === "learner" ? [] : [role as StaffRole];
        expect(decide(requirementFor(route), ctx(roles)).result).toBe(expected[i]);
      });
    });
    it(`anonymous → ${route}: signin`, () => {
      expect(decide(requirementFor(route), null).result).toBe("signin");
    });
  }

  it("a buyer's order pages stay open during setup (a first short course asks for certificate details)", () => {
    for (const p of ["/orders/o1", "/orders/o1/pay", "/orders/o1/cancel"]) {
      expect(decide(requirementFor(p), ctx([], { setupComplete: false })).result).toBe("allow");
    }
    expect(decide(requirementFor("/orders/o1/other"), ctx([], { setupComplete: false })).result).toBe("setup");
  });

  it("buying for others: the Who page needs a finished account; /claimed is open during setup", () => {
    const midSetup = ctx([], { setupComplete: false });
    expect(decide(requirementFor("/checkout/course/c1"), midSetup).result).toBe("setup");
    expect(decide(requirementFor("/claimed/r1"), midSetup).result).toBe("allow");
  });

  it("claim links are public (the token is the secret; claiming checks the account's email)", () => {
    const token = "Abc_def-1234567890XYZabcdefghijklmnopqrstuv";
    expect(decide(requirementFor(`/claim/${token}`), null).result).toBe("allow");
    expect(decide(requirementFor("/claim/short"), null).result).toBe("signin");
    expect(decide(requirementFor(`/claim/${token}/x`), null).result).toBe("signin");
  });

  it("bundle pages and covers are public (the page and the cover hide drafts themselves)", () => {
    for (const p of ["/learn/courses/bundles/b1", "/learn/courses/bundles/b1/cover"]) expect(decide(requirementFor(p), null).result).toBe("allow");
    expect(decide(requirementFor("/learn/courses/bundles/b1/other"), null).result).toBe("signin");
  });

  it("only the public course feed is open under /api/public (2026-12-16)", () => {
    expect(decide(requirementFor("/api/public/courses"), null).result).toBe("allow");
    for (const p of ["/api/public", "/api/public/courses/x", "/api/public/bundles"])
      expect(decide(requirementFor(p), null).result).not.toBe("allow");
  });

  it("course pages, bundles and the catalogue live under /learn/courses (2026-12-16); the rest of Learn still needs sign-in", () => {
    for (const p of ["/learn", "/learn/q1", "/learn/courses/q1/other", "/learn/courses/bundles/b1/x", "/learn/browse", "/learn/bundles/b1", "/courses/q1", "/bundles/b1"]) {
      expect(decide(requirementFor(p), null).result).toBe("signin");
    }
  });

  it("bundle admin screens: super admins can't open them, and SDP admins need a passkey", () => {
    for (const p of ["/admin/courses/bundles", "/admin/courses/bundles/b1/edit", "/api/admin/bundle"]) {
      expect(decide(requirementFor(p), ctx(["super_admin"])).result).toBe("forbidden");
      expect(decide(requirementFor(p), ctx(["sdp_admin"], { activePasskeys: 0 })).result).toBe("stepup");
    }
    // Admin → Courses itself is unchanged for super admins.
    expect(decide(requirementFor("/admin/courses"), ctx(["super_admin"])).result).toBe("allow");
  });

  it("Admin → Orders needs a passkey; super admins (publishing only) can't open it", () => {
    expect(decide(requirementFor("/admin/orders"), ctx(["sdp_admin"], { activePasskeys: 0 })).result).toBe("stepup");
    expect(decide(requirementFor("/admin/orders"), ctx(["super_admin"])).result).toBe("forbidden");
  });

  it("the Paystack webhook and the orders cron are public (checked inside the handlers)", () => {
    expect(decide(requirementFor("/api/paystack/webhook"), null).result).toBe("allow");
    expect(decide(requirementFor("/api/cron/orders"), null).result).toBe("allow");
    expect(decide(requirementFor("/api/cron/library-thumbnails"), null).result).toBe("allow");
    expect(decide(requirementFor("/api/paystack/other"), null).result).toBe("signin");
    expect(decide(requirementFor("/api/payfast/itn"), null).result).toBe("signin");
  });

  it("the practice endpoint and its purge cron are public; nothing next to them is (ADR-027)", () => {
    for (const p of ["/api/practice", "/api/practice/post", "/api/practice/get", "/api/practice/slow", "/api/practice/orders/3", "/api/cron/practice-purge"])
      expect(decide(requirementFor(p), null).result).toBe("allow");
    for (const p of ["/api/practices", "/api/practice-x", "/api/cron/practice-purge/x", "/api/admin/practice"])
      expect(decide(requirementFor(p), null).result).toBe("signin");
  });
});

// Digital library (design.md §14, 2026-12-15; public since 2026-12-16):
// everyone reads it, signed in or not; facilitators, SDP admins and super
// admins manage it.
const LIBRARY_PUBLIC = [
  "/library",
  "/library/r1",
  "/library/r1/view",
  "/library/r1/download",
  "/library/r1/open",
  "/library/r1/thumbnail",
];
const LIBRARY_MATRIX: [string, ("allow" | "forbidden")[]][] = [
  //                          learner fac assr  mod  admin eval
  ...LIBRARY_PUBLIC.map((p): [string, ("allow" | "forbidden")[]] => [p, [A, A, A, A, A, A]]),
  ["/admin/library", [F, F, F, F, A, F]],
  ["/staff/library", [F, A, F, F, A, F]],
  ["/api/library/upload", [F, A, F, F, A, F]],
];

describe("library routes per role", () => {
  for (const [route, expected] of LIBRARY_MATRIX) {
    COMMS_ROLES.forEach((role, i) => {
      it(`${role} → ${route}: ${expected[i]}`, () => {
        const roles = role === "learner" ? [] : [role as StaffRole];
        expect(decide(requirementFor(route), ctx(roles)).result).toBe(expected[i]);
      });
    });
    const anonymous = LIBRARY_PUBLIC.includes(route) ? "allow" : "signin";
    it(`anonymous → ${route}: ${anonymous}`, () => {
      expect(decide(requirementFor(route), null).result).toBe(anonymous);
    });
  }

  it("super admins manage the library; admins need a passkey, facilitators don't", () => {
    for (const p of ["/admin/library", "/staff/library", "/api/library/upload"]) {
      expect(decide(requirementFor(p), ctx(["super_admin"])).result).toBe("allow");
      expect(decide(requirementFor(p), ctx(["super_admin"], { activePasskeys: 0 })).result).toBe("stepup");
    }
    expect(decide(requirementFor("/admin/library"), ctx(["sdp_admin"], { activePasskeys: 0 })).result).toBe("stepup");
    expect(decide(requirementFor("/staff/library"), ctx(["facilitator"], { activePasskeys: 0 })).result).toBe("allow");
  });

  it("the library is open before setup is finished, but other paths under it are not", () => {
    expect(decide(requirementFor("/library/r1/view"), ctx([], { setupComplete: false })).result).toBe("allow");
    for (const p of ["/library/r1/other", "/library/r1/view/x", "/libraryx"]) {
      expect(decide(requirementFor(p), null).result).toBe("signin");
    }
  });
});
