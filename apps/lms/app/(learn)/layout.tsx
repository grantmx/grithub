import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { areaLinks } from "@/lib/shellLinks";
import { getActor, getServerCtx } from "@/lib/server/request";
import { shellState } from "@/lib/server/shell";

// Learner area: /, /learn/…, /library, /messages/…, /notifications, /sessions/…, /more (proxy enforces sign-in + setup).
export default async function LearnLayout({
  children,
}: {
  children: ReactNode;
}) {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  if (!actor) redirect("/signin");
  const state = await shellState(ctx, actor);
  return (
    <AppShell
      {...state}
      area="learner"
      // Staff only: ways into the Staff area and Admin (design.md §14, 2026-12-05).
      menuLinks={areaLinks(actor.roles, "learner")}
    >
      {children}
    </AppShell>
  );
}
