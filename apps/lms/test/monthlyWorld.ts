import { randomBytes } from "node:crypto";
import { type Database, cohorts, courseStaff, learnerIdentities, modules, qualifications, sections } from "db";
import { placeInNextGroup } from "@/lib/server/monthlyGroups";
import { makeUser } from "./helpers";

/** A paid course with monthly groups (ADR-025). All data here is fake. */
export async function makeMonthlyCourse(
  db: Database,
  opts: { kind?: "accredited" | "short_course"; facilitators?: number; durationDays?: number | null; lessons?: number } = {},
) {
  const tag = randomBytes(4).toString("hex");
  const kind = opts.kind ?? "short_course";
  const [q] = await db
    .insert(qualifications)
    .values({
      kind,
      title: `Fake monthly course ${tag}`,
      status: "active",
      priceCents: 45000,
      intake: "monthly",
      durationDays: opts.durationDays === undefined ? (kind === "accredited" ? 60 : null) : opts.durationDays,
      ...(kind === "accredited" ? { curriculumCode: `C-${tag}`, nqfLevel: 5 } : {}),
    })
    .returning();
  // A short course also keeps its open cohort (free-style enrolment must not be used).
  if (kind === "short_course") {
    await db.insert(cohorts).values({ qualificationId: q!.id, name: "Open enrolment", startsOn: "2026-01-01", openEnrolment: true });
  }
  const facilitators: string[] = [];
  for (let i = 0; i < (opts.facilitators ?? 1); i++) {
    const f = await makeUser(db, { passkeys: 1 });
    await db.insert(courseStaff).values({ qualificationId: q!.id, userId: f.id, role: "facilitator" });
    facilitators.push(f.id);
  }
  const [m] = await db
    .insert(modules)
    .values({ qualificationId: q!.id, code: `M-${tag}`, type: "knowledge", title: "Fake module", credits: 1, sortOrder: 1 })
    .returning();
  const lessons = await db
    .insert(sections)
    .values(
      Array.from({ length: opts.lessons ?? 2 }, (_, i) => ({
        moduleId: m!.id,
        title: `Lesson ${i + 1} (fake)`,
        curriculumComponentRef: `KT0${i + 1}`,
        sortOrder: i + 1,
      })),
    )
    .returning();
  return { ...q!, facilitators, firstSectionId: lessons[0]!.id, secondSectionId: lessons[1]?.id ?? lessons[0]!.id, lessonIds: lessons.map((l) => l.id) };
}

/** Place a new learner in the course's next group on or after `from`. */
export async function placeLearner(db: Database, qualificationId: string, from: string) {
  const user = await makeUser(db, { setupComplete: true });
  // Short-course learners also confirm certificate details during setup (fake values).
  await db.insert(learnerIdentities).values({
    userId: user.id,
    fullName: "Fake Learner",
    idType: "sa_id",
    idEnc: new Uint8Array(randomBytes(32)),
    idHash: randomBytes(32).toString("hex"),
    confirmedAt: new Date(),
  });
  const placed = await db.transaction((tx) =>
    placeInNextGroup(tx as unknown as Database, { userId: user.id, qualificationId, seatId: null, from, now: new Date() }),
  );
  return { user, placed: placed! };
}
