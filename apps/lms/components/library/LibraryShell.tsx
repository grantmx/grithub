import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { PublicShell } from "@/components/course/PublicShell";
import type { AccessContext } from "@/lib/access";
import type { ServerCtx } from "@/lib/server/context";
import { shellState } from "@/lib/server/shell";
import { areaLinks } from "@/lib/shellLinks";

/**
 * The Library's frame (design.md §14, 2026-12-16): public pages, so signed-in
 * viewers who finished setup get the app shell and everyone else the slim
 * public header with "Sign in" (back to this page), as on course pages.
 */
export async function LibraryShell({
  ctx,
  actor,
  here,
  children,
}: {
  ctx: ServerCtx;
  actor: AccessContext | null;
  /** This page's path, for "Sign in" to come back to. */
  here: string;
  children: ReactNode;
}) {
  if (!actor || !actor.setupComplete) {
    return (
      <PublicShell signedIn={actor !== null} signInHref={`/signin?next=${encodeURIComponent(here)}`}>
        {children}
      </PublicShell>
    );
  }
  const state = await shellState(ctx, actor);
  return (
    <AppShell
      {...state}
      area="learner"
      menuLinks={areaLinks(actor.roles, "learner")}
    >
      {children}
    </AppShell>
  );
}
