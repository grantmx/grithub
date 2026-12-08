import Link from "next/link";
import type { Metadata } from "next";
import { AuthPage } from "@/components/AuthPage";
import ui from "@/components/ui.module.css";
import { SignupForm } from "./SignupForm";

export const metadata: Metadata = { title: "Create an account" };

/**
 * Open sign-up (ADR-022; design.md §14, 2026-12-06): reached from "New here?
 * Create an account" under sign-in. Name and email, then an emailed link to
 * finish (passkey and privacy notice). Short courses only: accredited
 * programmes stay invite-only.
 * TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
 */
export default function SignupPage() {
  return (
    <AuthPage title="Create an account">
      <p className={ui.muted}>
        Sign up to take GRIT Hub short courses. We&apos;ll email you a link to finish setting up your account.
      </p>
      <SignupForm />
      <p className={ui.hint}>
        Already have an account? <Link href="/signin">Sign in</Link>
      </p>
    </AuthPage>
  );
}
