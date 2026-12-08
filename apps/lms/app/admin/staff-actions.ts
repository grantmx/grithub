"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AccessDeniedError } from "@/lib/server/auth";
import { InputError, has, id, ids, optionalText, text } from "@/lib/server/input";
import {
  OnboardingError,
  deactivateUser,
  resendInvitation,
  updatePersonDetails,
} from "@/lib/server/onboarding";
import { getActor, getServerCtx } from "@/lib/server/request";
import {
  type AssessorClash,
  type GrantInput,
  type GrantResult,
  grantRole,
  inviteStaff,
  revokeRole,
} from "@/lib/server/staff";

/**
 * Admin → People → Staff actions (design.md §14, 2026-12-06). Each one is
 * authorized in lib/server/staff.ts (SDP admin + passkey) as well as the proxy.
 */

export type StaffFormState = {
  error?: string;
  success?: string;
  /** Cohorts whose current assessor would be replaced; the dialog asks first. */
  needsConfirm?: AssessorClash[];
};

const STAFF_PAGE = "/admin/people?tab=staff";

async function run<T>(fn: (ctx: Awaited<ReturnType<typeof getServerCtx>>) => Promise<T>): Promise<T> {
  const ctx = await getServerCtx();
  try {
    return await fn(ctx);
  } catch (e) {
    if (e instanceof AccessDeniedError) {
      redirect(
        e.decision.result === "stepup"
          ? `/account/passkeys?required=1&next=${encodeURIComponent(STAFF_PAGE)}`
          : "/forbidden",
      );
    }
    throw e;
  }
}

const fail = (e: unknown): StaffFormState => {
  if (e instanceof OnboardingError || e instanceof InputError) return { error: e.message };
  throw e;
};

function grantInput(form: FormData): GrantInput {
  return {
    role: text(form, "role", 40),
    cohorts: has(form, "allCohorts") ? "all" : ids(form, "cohortId"),
    expiresOn: optionalText(form, "expiresOn", 10),
    replaceAssessor: has(form, "replaceAssessor"),
  };
}

function message(result: Extract<GrantResult, { ok: true }>, existing: boolean): string {
  const lead = result.replaced > 0 ? "Assessor replaced. " : "";
  if (result.invited) return `${lead}Invitation sent.`;
  return existing ? `${lead}Role added.` : `${lead}Role added to their existing account.`;
}

function settle(result: GrantResult, existing: boolean): StaffFormState {
  if (!result.ok) return { needsConfirm: result.needsConfirm };
  revalidatePath("/admin/people");
  return { success: message(result, existing) };
}

export async function inviteStaffAction(_prev: StaffFormState, form: FormData): Promise<StaffFormState> {
  try {
    const result = await run(async (ctx) =>
      inviteStaff(ctx, await getActor(ctx), {
        ...grantInput(form),
        name: text(form, "name", 200),
        email: text(form, "email", 300),
      }),
    );
    return settle(result, false);
  } catch (e) {
    return fail(e);
  }
}

export async function grantRoleAction(_prev: StaffFormState, form: FormData): Promise<StaffFormState> {
  try {
    const result = await run(async (ctx) =>
      grantRole(ctx, await getActor(ctx), id(form, "userId"), grantInput(form)),
    );
    return settle(result, true);
  } catch (e) {
    return fail(e);
  }
}

export async function revokeRoleAction(_prev: StaffFormState, form: FormData): Promise<StaffFormState> {
  try {
    const { deactivated } = await run(async (ctx) =>
      revokeRole(ctx, await getActor(ctx), {
        grantId: id(form, "grantId"),
        deactivate: has(form, "deactivate"),
      }),
    );
    revalidatePath("/admin/people");
    return { success: deactivated ? "Role removed and account deactivated." : "Role removed." };
  } catch (e) {
    return fail(e);
  }
}

/** People → ⋯ → Edit details (staff and learners): fix a name or email. */
export async function updatePersonAction(_prev: StaffFormState, form: FormData): Promise<StaffFormState> {
  try {
    const r = await run(async (ctx) =>
      updatePersonDetails(ctx, await getActor(ctx), id(form, "userId"), {
        name: text(form, "name", 200),
        email: text(form, "email", 300),
      }),
    );
    revalidatePath("/admin/people");
    if (!r.nameChanged && !r.emailChanged) return { success: "Nothing changed." };
    return {
      success: r.reinvited
        ? "Details saved. A new invitation went to the new email address; the old link no longer works."
        : r.emailChanged
          ? "Details saved. They now sign in with the new email address."
          : "Details saved.",
    };
  } catch (e) {
    return fail(e);
  }
}

export async function resendStaffInviteAction(form: FormData): Promise<void> {
  try {
    await run(async (ctx) => resendInvitation(ctx, await getActor(ctx), id(form, "userId"), null));
  } catch (e) {
    if (e instanceof OnboardingError || e instanceof InputError) redirect(`${STAFF_PAGE}&error=resend`);
    throw e;
  }
  redirect(`${STAFF_PAGE}&done=resent`);
}

export async function deactivateStaffAction(form: FormData): Promise<void> {
  try {
    await run(async (ctx) => deactivateUser(ctx, await getActor(ctx), id(form, "userId")));
  } catch (e) {
    if (e instanceof OnboardingError || e instanceof InputError) redirect(`${STAFF_PAGE}&error=deactivate`);
    throw e;
  }
  redirect(`${STAFF_PAGE}&done=deactivated`);
}
