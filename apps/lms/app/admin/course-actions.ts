"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AccessDeniedError } from "@/lib/server/auth";
import {
  CatalogueError,
  deleteTopic,
  reorderTopics,
  saveTopic,
  setCourseListing,
  setCoursePublished,
} from "@/lib/server/catalogue";
import { setCourseBook } from "@/lib/server/courseBook";
import {
  InputError,
  id,
  ids,
  isUuid,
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
  revalidatePath("/admin/courses/[qualificationId]/edit", "page");
  revalidatePath("/learn");
  revalidatePath("/learn/courses");
  revalidatePath("/");
  return null;
}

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
      }),
    )) ?? { success: topicId ? "Topic saved." : "Topic added." }
  );
}

/**
 * Save the topic order after a drag and drop or Move up / Move down (design.md
 * §14, 2026-12-06). Called directly from the topics column, not a form.
 */
export async function reorderTopicsAction(
  topicIds: string[],
): Promise<FormState> {
  if (
    !Array.isArray(topicIds) ||
    topicIds.length > 500 ||
    !topicIds.every((v) => typeof v === "string" && isUuid(v))
  )
    return {
      error: "That order couldn't be saved. Reload the page and try again.",
    };
  return (
    (await run(async (ctx) =>
      reorderTopics(ctx, await getActor(ctx), topicIds),
    )) ?? {
      success: "Order saved.",
    }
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
      success:
        "Topic deleted. Courses with no other topic moved to Other courses.",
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
        topicIds: ids(form, "topicId"),
        summary: optionalText(form, "summary", 2000) ?? "",
      }),
    )) ?? { success: "Saved." }
  );
}

/** The course's digital book; empty = none (design.md §14, 2027-01-01). */
export async function setCourseBookAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  return (
    (await run(async (ctx) =>
      setCourseBook(ctx, await getActor(ctx), {
        qualificationId: id(form, "qualificationId"),
        resourceId: optionalId(form, "resourceId") ?? null,
      }),
    )) ?? { success: "Digital book saved." }
  );
}

/** Publish: list on Learn with the card's topic and description (design.md §14, 2026-12-03). */
export async function publishCourseAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  return (
    (await run(async (ctx) =>
      setCoursePublished(ctx, await getActor(ctx), {
        qualificationId: id(form, "qualificationId"),
        published: true,
        topicIds: ids(form, "topicId"),
        summary: optionalText(form, "summary", 2000) ?? "",
      }),
    )) ?? { success: "Published. Learners can now find it on Learn." }
  );
}

/** Unpublish: hide from Learn. Enrolments and content are untouched. */
export async function unpublishCourseAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  return (
    (await run(async (ctx) =>
      setCoursePublished(ctx, await getActor(ctx), {
        qualificationId: id(form, "qualificationId"),
        published: false,
      }),
    )) ?? { success: "Unpublished. It no longer shows on Learn." }
  );
}
