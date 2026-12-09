"use server";

import { AccessDeniedError } from "@/lib/server/auth";
import { type Counts, type GroupKind, reviewOverview } from "@/lib/server/contentReview";
import { InputError, checkId } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";

export type GroupRow = {
  href: string;
  kind: GroupKind;
  ref: string;
  title: string;
  moduleCode: string;
  moduleTitle: string;
  counts: Counts;
};

/**
 * The lessons, topics and briefs of one module (or one short course's
 * modules), fetched only when its table is opened on the Content review list
 * (design.md §14, 2026-12-09). Same access as the page: reviewOverview
 * authorizes assessors, moderators, SDP admins and super admins.
 */
export async function loadReviewGroups(moduleIds: string[]): Promise<{ rows: GroupRow[] } | { error: string }> {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  try {
    if (!Array.isArray(moduleIds) || moduleIds.length === 0 || moduleIds.length > 50) throw new InputError();
    const ids = moduleIds.map(checkId);
    const mods = await reviewOverview(ctx, actor, { moduleIds: ids });
    return {
      rows: mods.flatMap((m) =>
        m.groups.map((g) => ({ href: g.href, kind: g.kind, ref: g.ref, title: g.title, moduleCode: m.code, moduleTitle: m.title, counts: g.counts })),
      ),
    };
  } catch (e) {
    if (e instanceof AccessDeniedError) return { error: "You can't see this list. Reload the page and sign in again." };
    if (e instanceof InputError) return { error: "That list could not be loaded." };
    throw e;
  }
}
