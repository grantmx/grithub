"use server";

import type { NarrationGrant } from "@/app/(learn)/actions";
import { AccessDeniedError, authorize } from "@/lib/server/auth";
import { evidenceStore } from "@/lib/server/evidenceStore";
import { InputError, checkId } from "@/lib/server/input";
import {
  LearningError,
  currentNarrationFile,
  publishedMedia,
} from "@/lib/server/learning";
import {
  type PlaybackGrant,
  playbackGrant,
  readMuxConfig,
} from "@/lib/server/mux";
import { PREVIEW } from "@/lib/server/preview";
import { RATE_LIMITS, enforceRateLimit } from "@/lib/server/ratelimit";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * Course preview media (design.md §14, 2026-12-06): the same short-lived
 * playback links learners get, for published media only, checked against the
 * preview roles instead of an enrolment. Nothing is recorded.
 */

const NARRATION_LINK_TTL_MS = 2 * 60 * 60 * 1000;

async function previewer() {
  const ctx = await getServerCtx();
  const actor = await authorize(
    ctx,
    await getActor(ctx),
    PREVIEW,
    "preview.media",
  );
  await enforceRateLimit(ctx, RATE_LIMITS.mediaPlayback, actor.userId);
  return ctx;
}

export async function previewNarrationAction(
  narrationId: string,
): Promise<NarrationGrant> {
  try {
    const ctx = await previewer();
    const { pathname } = await currentNarrationFile(ctx, checkId(narrationId));
    const store = evidenceStore();
    if (store.kind === "none") return { available: false };
    return {
      available: true,
      url: await store.signedGetUrl(pathname, NARRATION_LINK_TTL_MS),
    };
  } catch (e) {
    if (
      e instanceof LearningError ||
      e instanceof InputError ||
      e instanceof AccessDeniedError
    ) {
      return { available: false };
    }
    throw e;
  }
}

export async function previewPlaybackAction(
  contentItemId: string,
): Promise<PlaybackGrant> {
  try {
    const ctx = await previewer();
    const item = await publishedMedia(ctx, checkId(contentItemId));
    return playbackGrant(readMuxConfig(), item.playbackId);
  } catch (e) {
    if (
      e instanceof LearningError ||
      e instanceof InputError ||
      e instanceof AccessDeniedError
    ) {
      return { available: false };
    }
    throw e;
  }
}
