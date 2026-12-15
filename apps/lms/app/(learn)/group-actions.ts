"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AccessDeniedError } from "@/lib/server/auth";
import { InputError, id } from "@/lib/server/input";
import { GroupError, deferEnrolment } from "@/lib/server/monthlyGroups";
import { getActor, getServerCtx } from "@/lib/server/request";

export type DeferState = { error?: string; success?: string };

/** "Start in a later month" on the course page (ADR-025): until 14 days after the start. */
export async function deferAction(_prev: DeferState, form: FormData): Promise<DeferState> {
  const ctx = await getServerCtx();
  let qualificationId = "";
  try {
    qualificationId = id(form, "qualificationId");
    const moved = await deferEnrolment(ctx, await getActor(ctx), qualificationId, id(form, "cohortId"));
    revalidatePath(`/learn/${qualificationId}`);
    revalidatePath("/learn");
    revalidatePath("/");
    return { success: `You're now in the ${moved.name} group.` };
  } catch (e) {
    if (e instanceof AccessDeniedError) redirect("/signin");
    if (e instanceof GroupError || e instanceof InputError) return { error: e.message };
    throw e;
  }
}
