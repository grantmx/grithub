"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AccessDeniedError } from "@/lib/server/auth";
import { InputError, id, ids, optionalId, text } from "@/lib/server/input";
import { GroupError, moveToGroup, reassignFacilitator, saveMonthlySettings } from "@/lib/server/monthlyGroups";
import { OnboardingError } from "@/lib/server/onboarding";
import { getActor, getServerCtx } from "@/lib/server/request";
import type { FormState } from "./actions";

/** Admin → Courses → Edit → Monthly groups (ADR-025, design.md §14 2026-12-15). */
export async function saveMonthlySettingsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await getServerCtx();
  let qualificationId = "";
  try {
    qualificationId = id(form, "qualificationId");
    const rawDays = text(form, "durationDays").trim();
    await saveMonthlySettings(ctx, await getActor(ctx), {
      qualificationId,
      monthly: text(form, "intake") === "monthly",
      durationDays: rawDays === "" ? null : /^\d+$/.test(rawDays) ? Number(rawDays) : NaN,
      facilitatorIds: ids(form, "facilitatorId"),
      assessorId: optionalId(form, "assessorId") ?? null,
      moderatorIds: ids(form, "moderatorId"),
    });
  } catch (e) {
    if (e instanceof AccessDeniedError) {
      redirect(e.decision.result === "stepup" ? "/account/passkeys?required=1&next=/admin/courses" : "/forbidden");
    }
    if (e instanceof OnboardingError || e instanceof InputError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/admin/courses/${qualificationId}/edit`);
  revalidatePath("/admin/cohorts");
  return { success: "Monthly groups saved." };
}

async function runGroup(fn: () => Promise<unknown>, success: string): Promise<FormState> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof AccessDeniedError) {
      redirect(e.decision.result === "stepup" ? "/account/passkeys?required=1&next=/admin/people" : "/forbidden");
    }
    if (e instanceof GroupError || e instanceof InputError) return { error: e.message };
    throw e;
  }
  revalidatePath("/admin/people");
  revalidatePath("/admin/cohorts");
  return { success };
}

/** Admin → People → Move to a later group (starts fresh; ADR-025). */
export async function moveToGroupAction(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await getServerCtx();
  return runGroup(async () => moveToGroup(ctx, await getActor(ctx), id(form, "enrolmentId"), id(form, "cohortId")), "Moved.");
}

/** Admin → People → Change facilitator (monthly groups). */
export async function reassignFacilitatorAction(_prev: FormState, form: FormData): Promise<FormState> {
  const ctx = await getServerCtx();
  return runGroup(
    async () => reassignFacilitator(ctx, await getActor(ctx), id(form, "enrolmentId"), id(form, "facilitatorId")),
    "Facilitator changed.",
  );
}
