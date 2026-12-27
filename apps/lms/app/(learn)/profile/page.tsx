import Link from "next/link";
import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { users } from "db";
import { emailPrefsAction } from "@/app/(learn)/comms-actions";
import { revokePasskey } from "@/app/account/actions";
import { PasskeyRegister } from "@/components/PasskeyRegister";
import comms from "@/components/comms/learner.module.css";
import { Notice } from "@/components/comms/learner/Notice";
import page from "@/components/page.module.css";
import { CookieSettingsButton } from "@/components/analytics/CookieSettingsButton";
import { PageHero } from "@/components/PageHero";
import { ProfileSummary } from "@/components/profile/ProfileSummary";
import ui from "@/components/ui.module.css";
import { CertificateDetailsForm } from "@/app/setup/SetupForms";
import { passportCountryOptions } from "@/lib/countries";
import { listPasskeys } from "@/lib/server/auth";
import {
  CERTIFICATE_BRAND,
  listOwnCertificates,
} from "@/lib/server/certificates";
import { readOwnIdentity } from "@/lib/server/learnerIdentity";
import {
  type EmailPrefs,
  type Frequency,
  getEmailPrefs,
} from "@/lib/server/notify";
import { requirePage } from "@/lib/server/page";
import { listOwnOrders, orderPath } from "@/lib/server/orders";
import { ORDER_STATUS_LABEL, orderDate } from "@/components/orders/format";
import { formatPrice } from "@/lib/courseOffer";
import {
  areaById,
  loadCodeLists,
  readOwnProfile,
} from "@/lib/server/qctoProfile";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";

export const metadata: Metadata = { title: "Profile" };

const dateFmt = new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium" });

/** Error codes from revokePasskey (AuthError codes and not_found). */
const PASSKEY_ERRORS = new Set([
  "last_passkey",
  "not_found",
  "not_signed_in",
  "verification_failed",
  "challenge_invalid",
]);

const TYPES: { key: keyof EmailPrefs; label: string }[] = [
  { key: "announcements", label: "Announcements" },
  { key: "discussions", label: "Discussion replies" },
  { key: "messages", label: "Private messages" },
  { key: "tickets", label: "Help ticket updates" },
];

const CHOICES: { value: Frequency; label: string }[] = [
  { value: "instant", label: "Straight away" },
  { value: "digest", label: "Weekly summary (Mondays)" },
  { value: "off", label: "Off" },
];

/**
 * Profile (design.md §14, 2026-11-14): one page, stacked sections. Your
 * details (contact and QCTO details, read-only), Email notifications and
 * Passkeys. Replaces the More page and /account/profile + /account/notifications.
 * TODO(copy): wording to be supplied by GRIT Hub.
 */
export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string; error?: string; revoked?: string }>;
}) {
  const { ctx, actor } = await requirePage("/profile");
  const sp = await searchParams;
  const [[user], profile, lists, prefs, passkeys] = await Promise.all([
    ctx.db
      .select({ email: users.email, displayName: users.displayName })
      .from(users)
      .where(eq(users.id, actor.userId)),
    readOwnProfile(ctx, actor),
    loadCodeLists(ctx),
    getEmailPrefs(ctx, actor.userId),
    listPasskeys(ctx, actor.userId),
  ]);
  // Short courses (ADR-022): certificates and the details printed on them.
  const [certs, identity, orders] = await Promise.all([
    listOwnCertificates(ctx, actor),
    readOwnIdentity(ctx, actor),
    listOwnOrders(ctx, actor),
  ]);
  const area = profile.exists
    ? await areaById(ctx, profile.values.statssaAreaCode)
    : null;

  return (
    <div className={page.page}>
      {/* TODO(copy) */}
      <PageHero
        art="profile"
        title="Profile"
        byline="Your details, the emails we send you, and how you sign in."
      />

      {process.env.NEXT_PUBLIC_GA_ID ? (
        <section id="cookies" aria-labelledby="cookies-h" className={page.panel}>
          <h2 id="cookies-h" className={ui.h2}>
            Cookies
          </h2>
          <p className={ui.muted}>Choose whether course and checkout pages may use analytics and marketing cookies.</p>
          <CookieSettingsButton />
        </section>
      ) : null}

      <section id="details" aria-labelledby="details-h" className={page.panel}>
        <h2 id="details-h" className={ui.h2}>
          Your details
        </h2>
        {profile.exists ? (
          <>
            <p className={ui.muted}>
              These are the details we send to the QCTO to enrol and certify
              you.
              {profile.confirmedAt
                ? ` You confirmed them on ${dateFmt.format(profile.confirmedAt)}.`
                : ""}
            </p>
            <ProfileSummary
              values={profile.values}
              lists={lists}
              areaLabel={area?.label ?? ""}
              email={user?.email ?? ""}
              maskIds
            />
            <p className={ui.hint}>
              Something wrong? Ask your facilitator or the training provider to
              correct it.
            </p>
          </>
        ) : (
          <dl className={ui.stack} style={{ margin: 0 }}>
            <div>
              <dt className={ui.hint}>Name</dt>
              <dd style={{ margin: 0 }}>{user?.displayName}</dd>
            </div>
            <div>
              <dt className={ui.hint}>Email</dt>
              <dd style={{ margin: 0 }}>{user?.email}</dd>
            </div>
          </dl>
        )}
      </section>

      {certs.length > 0 || identity ? (
        <section
          id="certificates"
          aria-labelledby="certificates-h"
          className={page.panel}
        >
          {/* TODO(copy) */}
          <h2 id="certificates-h" className={ui.h2}>
            My certificates
          </h2>
          {certs.length === 0 ? (
            <p className={ui.muted}>
              Pass a short course&apos;s final exam to earn a certificate of
              completion.
            </p>
          ) : (
            <ul className={ui.stack} style={{ listStyle: "none", padding: 0 }}>
              {certs.map((c) => (
                <li key={c.id}>
                  <Link href={`/certificates/${c.number}`}>
                    {c.courseTitle}
                  </Link>
                  <div className={ui.hint}>
                    {c.number} ·{" "}
                    {new Intl.DateTimeFormat("en-ZA", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      timeZone: "Africa/Johannesburg",
                    }).format(c.issuedAt)}{" "}
                    ·{" "}
                    <Link
                      prefetch={false}
                      href={`/certificates/${c.number}/pdf`}
                      download
                    >
                      Download PDF
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {identity ? (
            <details>
              <summary>Certificate details: {identity.fullName}</summary>
              <p className={ui.hint}>
                New certificates use these details. To correct a certificate you
                already have, contact {CERTIFICATE_BRAND.issuer}.
              </p>
              <CertificateDetailsForm
                initial={{
                  fullName: identity.fullName,
                  idType: identity.idType,
                  idNumber: identity.idNumber,
                  passportCountry: identity.passportCountry ?? "",
                }}
                countries={passportCountryOptions()}
                next="/profile?done=certificate#certificates"
                submitLabel="Save"
              />
            </details>
          ) : null}
        </section>
      ) : null}

      {orders.length > 0 ? (
        // Orders (design.md §14, 2026-12-13): each links to its order page.
        <section id="orders" aria-labelledby="orders-h" className={page.panel}>
          <h2 id="orders-h" className={ui.h2}>
            Orders
          </h2>
          <ul className={ui.stack} style={{ listStyle: "none", padding: 0 }}>
            {orders.map((o) => (
              <li key={o.id}>
                <Link href={orderPath(o.id)}>{o.items}</Link>
                <div className={ui.hint}>
                  {o.reference} · {orderDate(o.createdAt)} · {formatPrice(o.totalCents)} ·{" "}
                  {ORDER_STATUS_LABEL[o.status]}
                  {o.receiptNumber && o.receiptUrl ? (
                    <>
                      {" · "}
                      <a href={o.receiptUrl} target="_blank" rel="noopener noreferrer">
                        Receipt {o.receiptNumber}
                        <span className={ui.srOnly}> (opens in a new tab)</span>
                      </a>
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section id="email" aria-labelledby="email-h" className={page.panel}>
        <h2 id="email-h" className={ui.h2}>
          Email notifications
        </h2>
        <Notice
          done={sp.done}
          error={
            sp.error && !PASSKEY_ERRORS.has(sp.error) ? sp.error : undefined
          }
        />
        <p className={ui.hint}>
          Choose when we email you. Everything still shows under Notifications
          in the app.
        </p>
        <form action={emailPrefsAction} className={comms.form}>
          {TYPES.map((t) => (
            <fieldset key={t.key} className={comms.fieldset}>
              <legend className={comms.legend}>{t.label}</legend>
              {CHOICES.map((c) => (
                <label key={c.value} className={comms.radio}>
                  <input
                    type="radio"
                    name={t.key}
                    value={c.value}
                    defaultChecked={prefs[t.key] === c.value}
                  />
                  {c.label}
                </label>
              ))}
            </fieldset>
          ))}
          <div className={comms.actions}>
            <SubmitButton type="submit" className={ui.button}>
              Save
            </SubmitButton>
          </div>
        </form>
        <Alert as="div" tone="info">
          <p style={{ margin: 0 }}>
            <strong>We always email you about:</strong> sign-in links and
            invitations, results being released, changes to assessment days and
            live sessions, and deadlines.
          </p>
        </Alert>
      </section>

      <section
        id="passkeys"
        aria-labelledby="passkeys-h"
        className={page.panel}
      >
        <h2 id="passkeys-h" className={ui.h2}>
          Passkeys
        </h2>
        {sp.error === "last_passkey" ? (
          <Alert role="alert" tone="error">
            Your role needs at least one passkey. Add another passkey before
            removing this one.
          </Alert>
        ) : sp.error && PASSKEY_ERRORS.has(sp.error) ? (
          <Alert role="alert" tone="error">
            That passkey couldn&apos;t be removed. Refresh the page and try
            again.
          </Alert>
        ) : null}
        {sp.revoked ? (
          <Alert role="status" tone="success">
            Passkey removed. It can no longer be used to sign in.
          </Alert>
        ) : null}
        {passkeys.length > 0 ? (
          <ul
            className={ui.stack}
            style={{ listStyle: "none", padding: 0, margin: 0 }}
          >
            {passkeys.map((p) => (
              <li key={p.id} className={ui.banner}>
                <div className={ui.spread}>
                  <div>
                    <strong>{p.deviceLabel}</strong>
                    <p className={ui.hint}>
                      Added {dateFmt.format(p.createdAt)}
                      {p.lastUsedAt
                        ? ` · last used ${dateFmt.format(p.lastUsedAt)}`
                        : " · not used yet"}
                    </p>
                  </div>
                  <form action={revokePasskey}>
                    <input type="hidden" name="passkeyId" value={p.id} />
                    <input type="hidden" name="from" value="profile" />
                    <SubmitButton
                      type="submit"
                      className={ui.textButton}
                      aria-label={`Remove passkey ${p.deviceLabel}`}
                    >
                      Remove
                    </SubmitButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className={ui.muted}>
            You don&apos;t have a passkey yet. A passkey lets you sign in with
            your fingerprint, face or screen lock.
          </p>
        )}
        <h3 className={comms.legend}>Add a passkey on this device</h3>
        <PasskeyRegister doneHref="/profile#passkeys" />
      </section>
    </div>
  );
}
