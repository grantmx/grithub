import { eq } from "drizzle-orm";
import { zipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { qualifications } from "db";
import { SHORT_EXAMPLE_FOLDER, SHORT_EXAMPLE_PACKAGE } from "@/lib/contentImport/exampleShortCourse";
import { setInterest } from "@/lib/server/catalogue";
import { runPackageImport } from "@/lib/server/contentImportRun";
import { getPublicCourse } from "@/lib/server/coursePublic";
import { enrolInShortCourse } from "@/lib/server/enrolment";
import { actorFor, createTestDb, makeCtx, makeUser, type TestDb } from "./helpers";

// The public course page's data (L30; ADR-023). All content is made up.

let t: TestDb;
let courseId: string;
beforeAll(async () => {
  t = await createTestDb();
  const admin = await person(["sdp_admin"]);
  const enc = new TextEncoder();
  const entries: Record<string, Uint8Array> = {};
  const files = {
    ...SHORT_EXAMPLE_PACKAGE,
    "course.yaml": `${SHORT_EXAMPLE_PACKAGE["course.yaml"]!.trimEnd()}\nsubtitle: "Be the reason customers come back"\n`,
  };
  for (const [k, v] of Object.entries(files)) entries[`${SHORT_EXAMPLE_FOLDER}/${k}`] = enc.encode(v);
  const state = await runPackageImport(admin.ctx, admin.actor, zipSync(entries), "import", () => undefined);
  if (state.stage !== "done") throw new Error("example import failed");
  courseId = state.qualificationId;
});
afterAll(async () => {
  await t?.teardown();
});

async function person(roles: NonNullable<Parameters<typeof makeUser>[1]>["roles"] = []) {
  const user = await makeUser(t.db, { roles, passkeys: 1 });
  const ctx = makeCtx(t.db);
  return { user, ctx, actor: (await actorFor(ctx, user.id)).actor };
}
const publish = (status: "draft" | "active") =>
  t.db.update(qualifications).set({ status }).where(eq(qualifications.id, courseId));

describe("getPublicCourse", () => {
  it("shows drafts only to publishers, as a preview", async () => {
    await publish("draft");
    const learner = await person();
    const admin = await person(["sdp_admin"]);
    expect(await getPublicCourse(makeCtx(t.db), courseId, null)).toBeNull();
    expect(await getPublicCourse(learner.ctx, courseId, learner.actor)).toBeNull();
    expect(await getPublicCourse(admin.ctx, courseId, admin.actor)).toMatchObject({ listed: false });
  });

  it("gives anyone a published course's outline, facts and exam rules (no lesson text)", async () => {
    await publish("active");
    const c = (await getPublicCourse(makeCtx(t.db), courseId, null))!;
    expect(c).toMatchObject({
      title: "Customer Service Basics",
      subtitle: "Be the reason customers come back",
      kind: "short_course",
      listed: true,
      finalExam: { questions: 6, passMarkPercent: 70, maxAttempts: 3, timeLimitMinutes: null },
      viewer: { signedIn: false, enrolled: false, interested: false },
    });
    expect(c.overview).toMatch(/^## Who it's for/);
    expect(c.modules.map((m) => [m.number, m.title, m.lessons.length])).toEqual([
      [1, "Welcoming customers", 2],
      [2, "Listening and complaints", 2],
    ]);
    expect(c.modules[0]!.lessons[0]).toMatchObject({ title: "Who is a customer?", minutes: 8 });
    expect(c.modules[0]!.lessons[0]!.outcomes.length).toBeGreaterThan(0);
    expect(c.totalMinutes).toBe(c.modules.reduce((n, m) => n + m.minutes, 0));
    // Only what a course advertises: no lesson bodies, questions or answers.
    expect(JSON.stringify(c)).not.toMatch(/option_a|correct|explanation/i);
  });

  it("knows the viewer's own enrolment and interest", async () => {
    const enrolled = await person();
    await enrolInShortCourse(enrolled.ctx, enrolled.actor, courseId);
    expect((await getPublicCourse(enrolled.ctx, courseId, enrolled.actor))!.viewer).toEqual({ signedIn: true, enrolled: true, interested: false, paidSeat: false });

    const keen = await person();
    await setInterest(keen.ctx, keen.actor, courseId, true);
    expect((await getPublicCourse(keen.ctx, courseId, keen.actor))!.viewer).toEqual({ signedIn: true, enrolled: false, interested: true, paidSeat: false });
  });

  it("changes version when the course changes (fresh syllabus)", async () => {
    const before = (await getPublicCourse(makeCtx(t.db), courseId, null))!.version;
    await t.db.update(qualifications).set({ overview: "## Changed", updatedAt: new Date(Date.now() + 1000) }).where(eq(qualifications.id, courseId));
    expect((await getPublicCourse(makeCtx(t.db), courseId, null))!.version).not.toBe(before);
  });

  it("404s unknown and archived courses", async () => {
    expect(await getPublicCourse(makeCtx(t.db), "11111111-1111-4111-8111-111111111111", null)).toBeNull();
    await t.db.update(qualifications).set({ archivedAt: new Date() }).where(eq(qualifications.id, courseId));
    expect(await getPublicCourse(makeCtx(t.db), courseId, null)).toBeNull();
  });
});
