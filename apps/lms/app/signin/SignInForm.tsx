"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  WebAuthnAbortService,
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  startAuthentication,
} from "@simplewebauthn/browser";
import ui from "@/components/ui.module.css";
import {
  completePasskeySignIn,
  getPasskeySignInOptions,
  sendMagicLink,
} from "./actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";
import clsx from "clsx";

/**
 * Sign-in (design decision 2026-11-11): email field + primary "Send me a
 * magic link"; an "or" divider and an outlined "Sign in with passkey"
 * shortcut. The email field has autocomplete="username webauthn" so the
 * browser still offers passkeys as soon as it is focused (conditional UI).
 */
export function SignInForm({
  next,
  initialError,
}: {
  next: string | null;
  initialError?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | undefined>(initialError);
  const [busy, setBusy] = useState(false);
  const [supported, setSupported] = useState(true);
  const [linkState, linkAction, linkPending] = useActionState(
    sendMagicLink,
    {},
  );
  const started = useRef(false);

  async function finish(
    response: Awaited<ReturnType<typeof startAuthentication>>,
  ) {
    const result = await completePasskeySignIn(response, next);
    if (result.ok) router.push(result.data.redirectTo);
    else setError(result.error);
  }

  // Conditional UI: start a background passkey request tied to autofill.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    setSupported(browserSupportsWebAuthn());
    void (async () => {
      if (!(await browserSupportsWebAuthnAutofill())) return;
      const opts = await getPasskeySignInOptions();
      if (!opts.ok) return;
      try {
        const response = await startAuthentication({
          optionsJSON: opts.data,
          useBrowserAutofill: true,
        });
        await finish(response);
      } catch {
        // Autofill was dismissed or replaced by the button flow: ignore.
      }
    })();
    return () => WebAuthnAbortService.cancelCeremony();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onPasskeyClick() {
    setError(undefined);
    setBusy(true);
    try {
      const opts = await getPasskeySignInOptions();
      if (!opts.ok) {
        setError(opts.error);
        return;
      }
      const response = await startAuthentication({ optionsJSON: opts.data });
      await finish(response);
    } catch {
      setError(
        "Passkey sign-in was cancelled or isn't available on this device.",
      );
    } finally {
      setBusy(false);
    }
  }

  const shownError = linkState.error ?? error;

  return (
    <div className={ui.stack}>
      {shownError ? (
        <Alert role="alert" tone="error">
          {shownError}
        </Alert>
      ) : null}

      <form action={linkAction} className={ui.stack} noValidate>
        <div className={ui.field}>
          <label htmlFor="email" className={ui.label}>
            Email
          </label>
          <input
            placeholder=" "
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username webauthn"
            className={ui.input}
            required
          />
        </div>

        <SubmitButton
          type="submit"
          className={clsx(ui.button, ui.full)}
          disabled={linkPending}
        >
          {linkPending ? "Sending…" : "Send me a magic link"}
        </SubmitButton>
      </form>

      {supported ? (
        <>
          <p className={ui.orDivider}>or</p>
          <SubmitButton
            type="button"
            className={clsx(ui.secondary, ui.full)}
            onClick={onPasskeyClick}
            pending={busy}
          >
            {busy ? "Waiting for your passkey…" : "Sign in with passkey"}
          </SubmitButton>
        </>
      ) : null}
    </div>
  );
}
