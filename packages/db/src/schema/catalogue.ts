import { sql } from "drizzle-orm";
import {
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, tenantId, tenantKey, updatedAt } from "./columns";
import { qualifications } from "./curriculum";
import { users } from "./people";

/**
 * A learner's "I'm interested" on a course in the Learn page's browse list
 * (design.md §14, 2026-11-14). Interest only: it never creates an enrolment.
 * One row per learner per course; withdrawing sets withdrawn_at, and
 * registering again clears it, so the row id stays stable for the Airtable
 * sync (event `course_interest.changed`).
 */
export const courseInterests = pgTable(
  "course_interests",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id),
    registeredAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    withdrawnAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("course_interests_tenant_user_qualification_uq").on(
      tenantKey(t.tenantId),
      t.userId,
      t.qualificationId,
    ),
    index("course_interests_qualification_idx")
      .on(t.qualificationId)
      .where(sql`${t.withdrawnAt} IS NULL`),
  ],
);
