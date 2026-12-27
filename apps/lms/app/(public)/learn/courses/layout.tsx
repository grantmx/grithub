import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { PublicShell } from "@/components/course/PublicShell";
import { getActor, getServerCtx } from "@/lib/server/request";
import { shellState } from "@/lib/server/shell";
import { areaLinks } from "@/lib/shellLinks";

/**
 * The frame for the catalogue, course and bundle pages: signed-in viewers
 * (setup done) get the app shell, everyone else the slim public header. It
 * lives here, not in each page, so it stays on screen while a page's
 * loading.tsx skeleton shows.
 */
export default async function CoursesLayout({ children }: { children: ReactNode }) {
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
