"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AccessDeniedError } from "@/lib/server/auth";
import {
  LibraryError,
  addLibraryFile,
  addLibraryLink,
  addLibraryVideo,
  deleteLibraryCategory,
  deleteLibraryResource,
  lookupLibraryVideo,
  recordLibraryPlay,
  reorderLibraryCategories,
  saveLibraryCategory,
  setLibraryResourceShown,
  updateLibraryResource,
} from "@/lib/server/library";
import {
  checkId,
  checkText,
  id,
  ids,
  InputError,
  isUuid,
  optionalId,
  optionalText,
  text,
} from "@/lib/server/input";
import {
  makeAutomaticThumbnail,
  refreshLibraryPicture,
  setLibraryPicture,
  resetLibraryPicture,
} from "@/lib/server/libraryThumbs";
import { RateLimitError } from "@/lib/server/ratelimit";
import { getActor, getServerCtx } from "@/lib/server/request";
import type { FormState } from "./actions";

/**
 * Digital library actions (design.md §14, 2026-12-15), used by Admin → Library
 * and Staff → Library (the same manager). `authorize` runs again inside
 * lib/server/library.ts: facilitators, SDP admins and super admins manage;
 * any signed-in user may record a video play.
 */

type Ctx = Awaited<ReturnType<typeof getServerCtx>>;
type Actor = Awaited<ReturnType<typeof getActor>>;

async function run(
  fn: (ctx: Ctx, actor: Actor) => Promise<unknown>,
): Promise<FormState | null> {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  try {
    await fn(ctx, actor);
  } catch (e) {
    if (e instanceof AccessDeniedError) {
      redirect(
        e.decision.result === "stepup"
          ? "/account/passkeys?required=1&next=/staff/library"
          : e.decision.result === "signin"
            ? "/signin"
            : "/forbidden",
      );
    }
    if (e instanceof LibraryError || e instanceof InputError)
      return { error: e.message };
    if (e instanceof RateLimitError)
      return { error: "Too many tries. Please wait a few minutes." };
    throw e;
  }
  revalidatePath("/library");
  revalidatePath("/admin/library");
  revalidatePath("/staff/library");
  return null;
}

/**
 * Make a new item's automatic picture straight away (design.md §14,
 * 2026-12-15). Never fails the save: without one the type tile shows and the
 * daily job tries again.
 */
async function withPicture(ctx: Ctx, id: string) {
  await makeAutomaticThumbnail(ctx, id).catch(() => "none");
}

const details = (form: FormData) => ({
  title: text(form, "title", 1000),
  description: optionalText(form, "description", 5000) ?? "",
  categoryIds: ids(form, "categoryId", 100),
});

/** After a direct upload: check the file and add it. Called by the uploader, not a form. */
export async function addLibraryFileAction(
  pathname: string,
  title: string,
  description: string,
  categoryIds: string[],
): Promise<FormState> {
  return (
    (await run(async (ctx, actor) =>
      withPicture(
        ctx,
        await addLibraryFile(ctx, actor, {
          pathname: checkText(pathname, 300),
          title: checkText(title, 1000),
          description: checkText(description, 5000),
          categoryIds: Array.isArray(categoryIds)
            ? categoryIds.slice(0, 100).map(checkId)
            : [],
        }),
      ),
    )) ?? { success: "File added to the library." }
  );
}

export type VideoLookup = {
  title: string | null;
  thumbnailUrl: string | null;
  error?: string;
};

/** "Paste link, auto-fill": the video's title and thumbnail. */
export async function lookupLibraryVideoAction(
  url: string,
): Promise<VideoLookup> {
  let found: VideoLookup = { title: null, thumbnailUrl: null };
  const state = await run(async (ctx, actor) => {
    const r = await lookupLibraryVideo(ctx, actor, checkText(url, 2000));
    found = { title: r.title, thumbnailUrl: r.thumbnailUrl };
  });
  return state?.error
    ? { title: null, thumbnailUrl: null, error: state.error }
    : found;
}

export async function addLibraryVideoAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  return (
    (await run((ctx, actor) =>
      addLibraryVideo(ctx, actor, {
        ...details(form),
        url: text(form, "url", 2000),
      }),
    )) ?? {
      success: "Video added to the library.",
    }
  );
}

export async function addLibraryLinkAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  return (
    (await run(async (ctx, actor) =>
      withPicture(
        ctx,
        await addLibraryLink(ctx, actor, {
          ...details(form),
          url: text(form, "url", 2000),
        }),
      ),
    )) ?? {
      success: "Link added to the library.",
    }
  );
}

/** Edit title, description and category (and the address, for links and videos). */
export async function updateLibraryResourceAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  return (
    (await run(async (ctx, actor) => {
      const resourceId = id(form, "resourceId");
      const url = optionalText(form, "url", 2000);
      await updateLibraryResource(ctx, actor, {
        id: resourceId,
        ...details(form),
        url,
      });
      // A link's new address may have a different picture (own pictures are kept).
      if (url !== undefined) await withPicture(ctx, resourceId);
    })) ?? { success: "Changes saved." }
  );
}

/** "Refresh picture": make the automatic picture again. */
export async function refreshLibraryPictureAction(
  resourceId: string,
): Promise<FormState> {
  let result = "none";
  const state = await run(async (ctx, actor) => {
    result = await refreshLibraryPicture(ctx, actor, checkId(resourceId));
  });
  return (
    state ?? {
      success:
        result === "made"
          ? "Picture refreshed."
          : result === "custom"
            ? "This item uses its own picture. Use the automatic picture from Edit first."
            : "No picture could be made, so it shows its type tile.",
    }
  );
}

/** After a direct upload of a staff member's own picture: check, crop and keep it. */
export async function setLibraryPictureAction(
  resourceId: string,
  pathname: string,
): Promise<FormState> {
  return (
    (await run((ctx, actor) =>
      setLibraryPicture(
        ctx,
        actor,
        checkId(resourceId),
        checkText(pathname, 300),
      ),
    )) ?? {
      success: "Picture changed.",
    }
  );
}

/** "Use automatic picture". */
export async function resetLibraryPictureAction(
  resourceId: string,
): Promise<FormState> {
  return (
    (await run((ctx, actor) =>
      resetLibraryPicture(ctx, actor, checkId(resourceId)),
    )) ?? {
      success: "Back to the automatic picture.",
    }
  );
}

export async function setLibraryShownAction(
  resourceId: string,
  shown: boolean,
): Promise<FormState> {
  return (
    (await run((ctx, actor) =>
      setLibraryResourceShown(ctx, actor, checkId(resourceId), shown === true),
    )) ?? {
      success: shown ? "Shown to learners again." : "Hidden from learners.",
    }
  );
}

export async function deleteLibraryResourceAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  return (
    (await run((ctx, actor) =>
      deleteLibraryResource(ctx, actor, id(form, "resourceId")),
    )) ?? { success: "Deleted." }
  );
}

export async function saveLibraryCategoryAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const categoryId = optionalId(form, "categoryId");
  return (
    (await run((ctx, actor) =>
      saveLibraryCategory(ctx, actor, {
        id: categoryId,
        name: text(form, "name", 200),
      }),
    )) ?? {
      success: categoryId ? "Category saved." : "Category added.",
    }
  );
}

/**
 * "Add a category" from inside an add or edit dialog (design.md §14,
 * 2026-12-15): creates it straight away and returns it, so the dialog can
 * select it. Not a form: called directly by the small category dialog.
 */
export async function addLibraryCategoryAction(
  name: string,
): Promise<{ id?: string; name?: string; error?: string }> {
  let created: { id: string; name: string } | null = null;
  const state = await run(async (ctx, actor) => {
    const clean = checkText(name, 200).trim();
    created = {
      id: await saveLibraryCategory(ctx, actor, { name: clean }),
      name: clean,
    };
  });
  if (state?.error || !created)
    return { error: state?.error ?? "Couldn't add the category." };
  return created;
}

export async function reorderLibraryCategoriesAction(
  categoryIds: string[],
): Promise<FormState> {
  if (
    !Array.isArray(categoryIds) ||
    categoryIds.length > 500 ||
    !categoryIds.every(isUuid)
  )
    return {
      error:
        "Something in that form wasn't valid. Reload the page and try again.",
    };
  return (
    (await run((ctx, actor) =>
      reorderLibraryCategories(ctx, actor, categoryIds),
    )) ?? {}
  );
}

export async function deleteLibraryCategoryAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  return (
    (await run((ctx, actor) =>
      deleteLibraryCategory(ctx, actor, id(form, "categoryId")),
    )) ?? { success: "Category deleted." }
  );
}

/** A learner pressed play on a library video (usage counts). Never fails the player. */
export async function recordLibraryPlayAction(
  resourceId: string,
): Promise<void> {
  if (!isUuid(resourceId)) return;
  const ctx = await getServerCtx();
  try {
    await recordLibraryPlay(ctx, await getActor(ctx), resourceId);
  } catch (e) {
    if (
      e instanceof LibraryError ||
      e instanceof AccessDeniedError ||
      e instanceof RateLimitError
    )
      return;
    throw e;
  }
}
