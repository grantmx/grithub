"use server";

import { redirect } from "next/navigation";
import { InputError, text } from "@/lib/server/input";
import { RateLimitError } from "@/lib/server/ratelimit";
import { getServerCtx } from "@/lib/server/request";
import { SignupError, requestSignup } from "@/lib/server/signup";

export type SignupState = { error?: string; name?: string; email?: string };

/** Open sign-up (ADR-022): always ends on "Check your email" unless the input is invalid. */
export async function signUp(_prev: SignupState, form: FormData): Promise<SignupState> {
  let name = "";
  let email = "";
  try {
    name = text(form, "name", 200);
    email = text(form, "email", 300);
    await requestSignup(await getServerCtx(), { name, email });
  } catch (e) {
    const error =
      e instanceof SignupError || e instanceof RateLimitError || e instanceof InputError
        ? e.message
        : "Something went wrong. Please try again.";
    return { error, name, email };
  }
  redirect("/signup/check-email");
}
