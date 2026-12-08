import Link from "next/link";
import type { Metadata } from "next";
import { AuthPage } from "@/components/AuthPage";
import ui from "@/components/ui.module.css";

export const metadata: Metadata = { title: "Check your email" };

// Same message whether or not the address already has an account (no enumeration).
// TODO(copy): wording to be supplied by GRIT Hub.
export default function SignupCheckEmailPage() {
  return (
    <AuthPage title="Check your email">
      <p className={ui.muted}>
        We&apos;ve sent you an email. Use the link in it to finish creating your account, or to sign in if you already
        have one. The link works once.
      </p>
      <Link href="/signin" className={ui.secondary}>
        Back to sign in
      </Link>
    </AuthPage>
  );
}
