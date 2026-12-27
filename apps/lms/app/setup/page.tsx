import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { users } from "db";
import { TrackEvent } from "@/components/analytics/TrackEvent";
import { AuthPage } from "@/components/AuthPage";
import { PasskeyRegister } from "@/components/PasskeyRegister";
import { ProfileSummary } from "@/components/profile/ProfileSummary";
import ui from "@/components/ui.module.css";
import { needsPasskey, safeNext } from "@/lib/access";
import { CURRENT_NOTICE, QCTO_SHARING_CONSENT } from "@/lib/popia";
import {
  PART_TITLES,
  PROFILE_PARTS,
  type ProfilePart,
  firstIncompletePart,
} from "@/lib/qctoProfile";
import { requirePage } from "@/lib/server/page";
import {
  areaById,
  loadCodeLists,
  readOwnProfile,
} from "@/lib/server/qctoProfile";
import { getSetupState, setupComplete } from "@/lib/server/setupState";
import { passportCountryOptions } from "@/lib/countries";
import { readOwnIdentity } from "@/lib/server/learnerIdentity";
import {
  CertificateDetailsForm,
  ConfirmProfileForm,
  ConsentForm,
  DetailsForm,
  ProfilePartForm,
} from "./SetupForms";

export const metadata: Metadata = { title: "Set up your account" };

function Steps({
  step,
  total,
  part,
}: {
  step: number;
  total: number;
  part?: ProfilePart | "review";
}) {
  const partNumber = part
    ? part === "review"
      ? PROFILE_PARTS.length + 1
      : PROFILE_PARTS.indexOf(part) + 1
    : 0;
  return (
    <div className={ui.steps}>
      <p className={ui.hint}>
        Step {step} of {total}
      </p>
      <div className={ui.stepTrack} aria-hidden="true">
        <div
          className={ui.stepFill}
          style={{ width: `${(step / total) * 100}%` }}
        />
      </div>
      {part ? (
        <p className={ui.hint}>
          Your details · Part {partNumber} of {PROFILE_PARTS.length + 1}:{" "}
          {PART_TITLES[part]}
        </p>
      ) : null}
    </div>
  );
}

const NEW_ACCOUNT_MS = 7 * 24 * 60 * 60 * 1000;

const PARTS_AND_REVIEW: readonly (ProfilePart | "review")[] = [
  ...PROFILE_PARTS,
  "review",
];

/**
 * First-time setup (design gate: one step per screen, "Step x of n").
 * Learners: 1 details → 2 notice + QCTO sharing consent → 3 QCTO profile
 * (About you → Contact & address → Background → Review & confirm) → 4 passkey.
 * Short-course learners (ADR-022): 1 details → 2 notice → certificate details
 * (name + SA ID or passport) → passkey; both kinds of learner do the QCTO
 * profile first, then the certificate details.
 * Staff: 1 details → 2 notice → 3 passkey.
 * Also used when the notice or the QCTO consent version changes.
 */
export default async function SetupPage({
  searchParams,
}: {
  /** next: where to go when setup is done (e.g. the short course just enrolled on). */
  searchParams: Promise<{ step?: string; part?: string; next?: string }>;
}) {
  const { ctx, actor } = await requirePage("/setup");
  const { step, part, next: nextParam } = await searchParams;
  const next = safeNext(nextParam, "/");
  const [user] = await ctx.db
    .select({ displayName: users.displayName, email: users.email, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, actor.userId));
  const state = await getSetupState(ctx, actor.userId);
  if (!user || !state) redirect("/signin");
  const total = 3 + (state.isLearner ? 1 : 0) + (state.shortCourseLearner ? 1 : 0);

  if (setupComplete(state)) {
    if (actor.activePasskeys > 0) redirect(next);
    const canSkip = !needsPasskey(actor.roles);
    return (
      <AuthPage title="Add a passkey">
        <Steps step={total} total={total} />
        {/* A new learner account (not staff, not an old account adding a passkey). */}
        {canSkip && !state.isLearner && ctx.now().getTime() - user.createdAt.getTime() < NEW_ACCOUNT_MS ? (
          <TrackEvent name="sign_up" params={{ method: "email" }} onceKey="sign_up" />
        ) : null}
        <p className={ui.muted}>
          A passkey lets you sign in with your fingerprint, face or screen lock
          instead of waiting for an email. It stays on your device; we never see
          your fingerprint or face.
        </p>
        <PasskeyRegister doneHref={next} buttonLabel="Create passkey" />
        {canSkip ? (
          <Link href={next} className={ui.textButton}>
            Skip for now (sign in with email links)
          </Link>
        ) : (
          <p className={ui.hint}>
            Your role needs a passkey to open marking, moderation or admin
            screens.
          </p>
        )}
      </AuthPage>
    );
  }

  const consentsDone =
    state.status === "active" &&
    state.noticeCurrent &&
    (!state.isLearner || state.qctoConsentCurrent);

  // Step 3: the QCTO profile (learners, after both consents).
  // Certificate details (short courses), after the QCTO profile if there is one.
  if (
    consentsDone &&
    state.shortCourseLearner &&
    !state.identityConfirmed &&
    (!state.isLearner || state.profileConfirmed) &&
    step !== "1" &&
    step !== "2"
  ) {
    const saved = await readOwnIdentity(ctx, actor);
    return (
      <AuthPage title="Your certificate details">
        <Steps step={state.isLearner ? 4 : 3} total={total} />
        <p className={ui.muted}>
          When you pass a short course, GRIT Hub gives you a certificate of completion. Tell us how your name should
          appear on it, and which ID or passport it should show.
        </p>
        <CertificateDetailsForm
          initial={{
            fullName: saved?.fullName ?? user.displayName,
            idType: saved?.idType ?? "",
            idNumber: saved?.idNumber ?? "",
            passportCountry: saved?.passportCountry ?? "",
          }}
          countries={passportCountryOptions()}
          backHref="/setup?step=2"
          next={nextParam ? `/setup?next=${encodeURIComponent(next)}` : undefined}
        />
      </AuthPage>
    );
  }

  if (consentsDone && state.isLearner && !state.profileConfirmed && step !== "1" && step !== "2") {
    const [profile, lists] = await Promise.all([
      readOwnProfile(ctx, actor),
      loadCodeLists(ctx),
    ]);
    const area = await areaById(ctx, profile.values.statssaAreaCode);
    const areaOk = (code: string, province: string) =>
      Boolean(area && area.code === code && area.provinceCode === province);
    const firstOpen = firstIncompletePart(profile.values, lists, {
      areaInProvince: areaOk,
      today: ctx.now(),
    });
    // Parts open in order: a learner can go back, but not skip ahead.
    const requested = PARTS_AND_REVIEW.find((p) => p === part);
    const current =
      requested &&
      PARTS_AND_REVIEW.indexOf(requested) <= PARTS_AND_REVIEW.indexOf(firstOpen)
        ? requested
        : firstOpen;
    const i = PARTS_AND_REVIEW.indexOf(current);
    const backHref =
      i === 0 ? "/setup?step=2" : `/setup?part=${PARTS_AND_REVIEW[i - 1]}`;

    if (current === "review") {
      return (
        <AuthPage title="Check your details">
          <Steps step={3} total={total} part="review" />
          <p className={ui.muted}>
            The QCTO uses these details to enrol and certify you. Please check
            that they match your ID or passport exactly.
          </p>
          <ProfileSummary
            values={profile.values}
            lists={lists}
            areaLabel={area?.label ?? ""}
            email={user.email}
            maskIds={false}
            editHref={(p) => `/setup?part=${p}`}
          />
          <ConfirmProfileForm backHref={backHref} />
        </AuthPage>
      );
    }
    return (
      <AuthPage title={PART_TITLES[current]}>
        <Steps step={3} total={total} part={current} />
        {current === "about" && !profile.exists ? (
          <p className={ui.muted}>
            The QCTO needs these details to enrol you for the external
            assessment and certify you. It takes about 5 minutes. Have your ID
            or passport with you.
          </p>
        ) : null}
        <ProfilePartForm
          part={current}
          values={profile.values}
          lists={lists}
          initialArea={area ? { code: area.code, label: area.label } : null}
          email={user.email}
          backHref={backHref}
        />
      </AuthPage>
    );
  }

  if (step === "2" || (consentsDone === false && state.noticeCurrent)) {
    return (
      <AuthPage title="Your privacy">
        <Steps step={2} total={total} />
        <article
          className={ui.notice}
          aria-label={CURRENT_NOTICE.title}
          tabIndex={0}
        >
          <h2 className={ui.h2}>{CURRENT_NOTICE.title}</h2>
          {CURRENT_NOTICE.sections.map((s) => (
            <section key={s.heading}>
              <h3>{s.heading}</h3>
              {s.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </section>
          ))}
          <p className={ui.hint}>Notice version {CURRENT_NOTICE.version}</p>
        </article>
        <ConsentForm
          version={CURRENT_NOTICE.version}
          qcto={state.isLearner ? QCTO_SHARING_CONSENT : undefined}
          backHref="/setup?step=1"
        />
      </AuthPage>
    );
  }

  return (
    <AuthPage title="Confirm your details">
      <Steps step={1} total={total} />
      <DetailsForm displayName={user.displayName} email={user.email} />
    </AuthPage>
  );
}
