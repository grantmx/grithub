import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { signOut } from "@/app/account/actions";
import { Alert } from "@/components/Alert";
import { AppShell } from "@/components/AppShell";
import { PublicShell } from "@/components/course/PublicShell";
import learn from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import { claimPath } from "@/lib/checkout";
import { ClaimError, claimByToken, lookupClaim } from "@/lib/server/claims";
import { getActor, getServerCtx } from "@/lib/server/request";
import { shellState } from "@/lib/server/shell";
import { areaLinks } from "@/lib/shellLinks";

// The link is a secret: keep it out of search engines and referrers.
export const metadata: Metadata = { title: "Claim your place", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * A claim link from "<buyer> bought you a place on <course>" (design.md §14,
 * 2026-12-13, phase 3). Public. Signed out: sign in (a passkey comes back
 * here) or sign up (the place then waits on Home). Signed in with the invited
 * email: claimed at once, then /claimed/<id>. Another email: say whose it is.
 */
export default async function ClaimPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  const found = await lookupClaim(ctx, code, actor);
  const here = encodeURIComponent(claimPath(code));

  let body: ReactNode;
  if (found.state === "gone") {
    body = (
      <>
        <h1 className={ui.h2}>This link has stopped working</h1>
        <p>
          The place may have been given to someone else, or a newer link sent. If someone bought you a place, ask them to
          send it again.
        </p>
      </>
    );
  } else if (found.state === "claimed") {
    if (found.forViewer) redirect(`/claimed/${found.recipientId}`);
    body = (
      <>
        <h1 className={ui.h2}>This place has already been claimed</h1>
        <p>If you think that&apos;s wrong, ask {found.buyerName}, who bought it.</p>
      </>
    );
  } else if (found.state === "withdrawn") {
    body = (
      <>
        <h1 className={ui.h2}>This place is no longer available</h1>
        <p>Ask {found.buyerName}, who bought it, if you expected it.</p>
      </>
    );
  } else if (found.state === "expired") {
    body = (
      <>
        <h1 className={ui.h2}>This link has expired</h1>
        <p>Links work for 30 days. Ask {found.buyerName} to send it again from their order.</p>
      </>
    );
  } else if (!actor) {
    body = (
      <>
        <h1 className={ui.h2}>
          {found.buyerName} bought you a place on {found.what}
        </h1>
        <p>
          Sign in with <strong>{found.maskedEmail}</strong> to claim it.
        </p>
        <div className={ui.row}>
          <Link href={`/signin?next=${here}`} className={learn.button}>
            Sign in to claim
          </Link>
        </div>
        <p className={ui.muted}>
          New here? <Link href="/signup">Sign up</Link> with that email. Your place will be waiting on Home.
        </p>
      </>
    );
  } else if (!found.forViewer) {
    body = (
      <>
        <h1 className={ui.h2}>This place is for someone else&apos;s email</h1>
        <p>
          {found.buyerName} bought this place for <strong>{found.maskedEmail}</strong>. Sign out, then sign in with that
          email and open the link again.
        </p>
        <form action={signOut}>
          <SubmitButton type="submit" className={ui.secondary}>
            Sign out
          </SubmitButton>
        </form>
      </>
    );
  } else {
    let problem: string | null = null;
    try {
      await claimByToken(ctx, actor, code);
    } catch (e) {
      if (!(e instanceof ClaimError)) throw e;
      problem = e.message;
    }
    if (!problem) redirect(`/claimed/${found.recipientId}`);
    body = (
      <>
        <h1 className={ui.h2}>We couldn&apos;t claim this place</h1>
        <Alert role="alert" tone="error" stay dismissible={false}>
          {problem}
        </Alert>
      </>
    );
  }

  const view = (
    <div className={page.page}>
      <section className={page.panel} aria-live="polite">
        <div className={ui.stack}>{body}</div>
      </section>
    </div>
  );
  if (!actor || !actor.setupComplete) {
    return <PublicShell signedIn={actor !== null} signInHref={`/signin?next=${here}`}>{view}</PublicShell>;
  }
  const state = await shellState(ctx, actor);
  return (
    <AppShell {...state} area="learner" menuLinks={areaLinks(actor.roles, "learner")}>
      {view}
    </AppShell>
  );
}
