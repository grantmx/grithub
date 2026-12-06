import { eq, sql } from "drizzle-orm";
import { users } from "db";
import { CURRENT_NOTICE, QCTO_SHARING_CONSENT } from "@/lib/popia";
import type { ServerCtx } from "./context";

/**
 * Where a user is in first-time setup. Learners on an accredited programme
 * also need the current QCTO sharing consent and a confirmed QCTO profile.
 * Learners on a non-accredited short course (ADR-022) instead confirm the name
 * and ID or passport for their certificate. Used by the session loader
 * (AccessContext.setupComplete) and /setup.
 */

export type SetupState = {
  status: "invited" | "active" | "suspended";
  noticeCurrent: boolean;
  /** Has an enrolment on an accredited programme, so the QCTO consent and profile apply. */
  isLearner: boolean;
  qctoConsentCurrent: boolean;
  profileConfirmed: boolean;
  /** Has an enrolment on a short course, so certificate details apply. */
  shortCourseLearner: boolean;
  identityConfirmed: boolean;
};

/** SQL pieces shared by the session loader and the setup page. */
export const setupColumns = {
  isLearner: sql<boolean>`exists(select 1 from enrolments e join cohorts c on c.id = e.cohort_id join qualifications q on q.id = c.qualification_id where e.user_id = "users"."id" and q.kind = 'accredited')`,
  shortCourseLearner: sql<boolean>`exists(select 1 from enrolments e join cohorts c on c.id = e.cohort_id join qualifications q on q.id = c.qualification_id where e.user_id = "users"."id" and q.kind = 'short_course')`,
  identityConfirmed: sql<boolean>`exists(select 1 from learner_identities li where li.user_id = "users"."id" and li.confirmed_at is not null)`,
  qctoConsentCurrent: sql<boolean>`coalesce((select c.granted and c.notice_version = ${QCTO_SHARING_CONSENT.version} from consent_records c where c.user_id = "users"."id" and c.kind = 'qcto_sharing' order by c.accepted_at desc, c.id desc limit 1), false)`,
  profileConfirmed: sql<boolean>`exists(select 1 from learner_qcto_profiles p where p.user_id = "users"."id" and p.confirmed_at is not null)`,
};

export function setupComplete(s: SetupState): boolean {
  return (
    s.status === "active" &&
    s.noticeCurrent &&
    (!s.isLearner || (s.qctoConsentCurrent && s.profileConfirmed)) &&
    (!s.shortCourseLearner || s.identityConfirmed)
  );
}

export async function getSetupState(
  ctx: Pick<ServerCtx, "db">,
  userId: string,
): Promise<SetupState | undefined> {
  const [row] = await ctx.db
    .select({
      status: users.status,
      noticeVersion: users.popiaNoticeVersion,
      ...setupColumns,
    })
    .from(users)
    .where(eq(users.id, userId));
  if (!row) return undefined;
  return {
    status: row.status,
    noticeCurrent: row.noticeVersion === CURRENT_NOTICE.version,
    isLearner: row.isLearner,
    qctoConsentCurrent: row.qctoConsentCurrent,
    profileConfirmed: row.profileConfirmed,
    shortCourseLearner: row.shortCourseLearner,
    identityConfirmed: row.identityConfirmed,
  };
}
