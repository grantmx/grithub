"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AccessDeniedError } from "@/lib/server/auth";
import { EnrolError, enrolInShortCourse } from "@/lib/server/enrolment";
import { InputError, id } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";
import { getSetupState, setupComplete } from "@/lib/server/setupState";

/**
 * "Enrol" on a free short course card (ADR-022). The learner lands on the
 * course. The first short course also needs their certificate details, so
 * they go through /setup first and come back to the course afterwards.
 */
export async function enrolAction(form: FormData) {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  if (!actor) redirect("/signin");
  let qualificationId = "";
  try {
    qualificationId = id(form, "qualificationId");
    await enrolInShortCourse(ctx, actor, qualificationId);
  } catch (e) {
    if (e instanceof AccessDeniedError)
      redirect(e.decision.result === "setup" ? "/setup" : "/signin");
    if (e instanceof EnrolError || e instanceof InputError)
      redirect("/learn/courses?enrol=error");
    throw e;
  }
  revalidatePath("/learn");
  revalidatePath("/learn/courses");
  revalidatePath("/");
  const course = `/learn/${qualificationId}`;
  const state = await getSetupState(ctx, actor.userId);
  if (state && !setupComplete(state))
    redirect(`/setup?next=${encodeURIComponent(course)}`);
  redirect(course);
}
