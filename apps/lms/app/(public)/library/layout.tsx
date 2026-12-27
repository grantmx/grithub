import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { PublicShell } from "@/components/course/PublicShell";
import { getActor, getServerCtx } from "@/lib/server/request";
import { shellState } from "@/lib/server/shell";
import { areaLinks } from "@/lib/shellLinks";

/**
 * The Library's frame (design.md §14, 2026-12-16): public pages, so signed-in
 * viewers who finished setup get the app shell and everyone else the slim
 * public header. A layout, so it stays on screen while loading.tsx shows.
 */
export default async function LibraryLayout({ children }: { children: ReactNode }) {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  if (actor === null || !actor.setupComplete) {
    return <PublicShell signedIn={actor !== null}>{children}</PublicShell>;
  }
  const state = await shellState(ctx, actor);
  return (
    <AppShell {...state} area="learner" menuLinks={areaLinks(actor.roles, "learner")}>
      {children}
    </AppShell>
  );
}
