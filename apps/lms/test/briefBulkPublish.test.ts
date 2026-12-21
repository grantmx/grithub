import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { briefCriteria, briefVariants, modules, practicalBriefs } from "db";
import { approveForTest } from "db/testing";
import type { AccessContext } from "@/lib/access";
import { AccessDeniedError } from "@/lib/server/auth";
import { listBriefs, publishBriefs } from "@/lib/server/briefAuthoring";
import { actorFor, createTestDb, makeCohort, makeCtx, makeUser, type TestDb } from "./helpers";

/** Admin → Practical tasks: Course column data, which drafts are ready, and bulk publish (design.md §14, 2026-12-21). */

let t: TestDb;
let admin: AccessContext;
let facilitator: AccessContext;
let moduleId: string;

async function brief(opts: { criteria?: boolean; variants?: boolean; approved?: boolean; title: string }) {
  const [b] = await t.db
    .insert(practicalBriefs)
    .values({ moduleId, curriculumComponentRef: "PM-PS01", title: opts.title, instructions: "Do it (fake).", assessmentCriteria: "AC1", mode: "submission", maxAttempts: 2 })
    .returning();
  if (opts.criteria !== false) await t.db.insert(briefCriteria).values({ briefId: b!.id, code: "AC1", label: "Criterion (fake)", sortOrder: 1 });
  if (opts.variants !== false) await t.db.insert(briefVariants).values({ briefId: b!.id, label: "A", variantInstructions: "Variant A (fake)", status: "active" });
  if (opts.approved !== false) await approveForTest(t.db, { type: "practical_brief", id: b!.id, version: 1 });
  return b!.id;
}

beforeAll(async () => {
  t = await createTestDb();
  const a = await makeUser(t.db, { roles: ["sdp_admin"], passkeys: 1 });
  admin = (await actorFor(makeCtx(t.db), a.id)).actor;
  const f = await makeUser(t.db, { roles: ["facilitator"], passkeys: 1 });
  facilitator = (await actorFor(makeCtx(t.db), f.id)).actor;
  const cohort = await makeCohort(t.db);
  const [mod] = await t.db
    .insert(modules)
    .values({ qualificationId: cohort.qualificationId, code: "PM-BULK", type: "practical", title: "Bulk module (fake)", credits: 4 })
    .returning();
  moduleId = mod!.id;
});
afterAll(async () => {
  await t?.teardown();
});

describe("listBriefs readiness", () => {
  it("returns the course title and why a draft can't be published", async () => {
    const ready = await brief({ title: "Ready" });
    const unapproved = await brief({ title: "Unapproved", approved: false });
    const noCriteria = await brief({ title: "No criteria", criteria: false });
    const noVariants = await brief({ title: "No variants", variants: false });
    const rows = await listBriefs(makeCtx(t.db), admin);
    const by = (id: string) => rows.find((r) => r.id === id)!;
    expect(by(ready).blocker).toBeNull();
    expect(by(ready).qualificationTitle).toBe("Test qualification (fake)");
    expect(by(unapproved).blocker).toMatch(/approval/i);
    expect(by(noCriteria).blocker).toMatch(/criterion/i);
    expect(by(noVariants).blocker).toMatch(/variant/i);
  });
});

describe("publishBriefs", () => {
  it("publishes the ready ones and reports the rest without stopping", async () => {
    const a = await brief({ title: "Bulk A" });
    const b = await brief({ title: "Bulk B" });
    const bad = await brief({ title: "Bulk not approved", approved: false });
    const res = await publishBriefs(makeCtx(t.db), admin, [a, bad, b, a]);
    expect(res.published.sort()).toEqual(["Bulk A", "Bulk B"]);
    expect(res.failed).toHaveLength(1);
    expect(res.failed[0]!.title).toBe("Bulk not approved");
    const status = async (id: string) => (await t.db.select().from(practicalBriefs).where(eq(practicalBriefs.id, id)))[0]!.status;
    expect(await status(a)).toBe("published");
    expect(await status(b)).toBe("published");
    expect(await status(bad)).toBe("draft");
  });

  it("skips tasks that are already published", async () => {
    const a = await brief({ title: "Already" });
    await publishBriefs(makeCtx(t.db), admin, [a]);
    const again = await publishBriefs(makeCtx(t.db), admin, [a]);
    expect(again).toEqual({ published: [], failed: [] });
  });

  it("is for SDP admins only", async () => {
    const a = await brief({ title: "Not yours" });
    await expect(publishBriefs(makeCtx(t.db), facilitator, [a])).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(listBriefs(makeCtx(t.db), facilitator)).rejects.toBeInstanceOf(AccessDeniedError);
  });
});
