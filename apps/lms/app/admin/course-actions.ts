"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AccessDeniedError } from "@/lib/server/auth";
import {
  CatalogueError,
  deleteTopic,
  saveTopic,
  setCourseListing,
} from "@/lib/server/catalogue";
import {
  InputError,
  id,
  optionalId,
  optionalText,
  text,
} from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";
import type { FormState } from "./actions";

/**
 * Admin → Courses (design.md §14, 2026-11-14): topics and each course's
 * browse-list topic and description. `authorize` (SDP admin + passkey) runs
 * inside lib/server/catalogue.ts.
 */

async function run(
  fn: (ctx: Awaited<ReturnType<typeof getServerCtx>>) => Promise<unknown>,
): Promise<FormState | null> {
  const ctx = await getServerCtx();
  try {
    await fn(ctx);
  } catch (e) {
    if (e instanceof AccessDeniedError) {
      redirect(
        e.decision.result === "stepup"
          ? "/account/passkeys?required=1&next=/admin/courses"
          : "/forbidden",
      );
    }
    if (e instanceof CatalogueError || e instanceof InputError)
      return { error: e.message };
    throw e;
  }
  revalidatePath("/admin/courses");
  return null;
}

const position = (form: FormData) => {
  const raw = text(form, "sortOrder", 10).trim();
  return raw === "" ? 0 : Number(raw);
};

export async function saveTopicAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const topicId = optionalId(form, "topicId");
  return (
    (await run(async (ctx) =>
      saveTopic(ctx, await getActor(ctx), {
        id: topicId,
        name: text(form, "name", 200),
        sortOrder: position(form),
      }),
    )) ?? { success: topicId ? "Topic saved." : "Topic added." }
  );
}

export async function deleteTopicAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  return (
    (await run(async (ctx) =>
      deleteTopic(ctx, await getActor(ctx), id(form, "topicId")),
    )) ?? {
      success: "Topic deleted. Its courses moved to Other courses.",
    }
  );
}

export async function setCourseListingAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  return (
    (await run(async (ctx) =>
      setCourseListing(ctx, await getActor(ctx), {
        qualificationId: id(form, "qualificationId"),
        topicId: optionalId(form, "topicId") ?? null,
        summary: optionalText(form, "summary", 2000) ?? "",
      }),
    )) ?? { success: "Saved." }
  );
}
