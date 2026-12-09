import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert } from "@/components/Alert";
import { BriefEditor } from "@/components/review/BriefEditor";
import ui from "@/components/ui.module.css";
import { safeNext } from "@/lib/access";
import { getBriefForWordingEdit } from "@/lib/server/briefAuthoring";
import { requirePage } from "@/lib/server/page";
import { PracticalError } from "@/lib/server/practical";

export const metadata: Metadata = { title: "Edit practical brief" };

/** Assessors and SDP admins: edit a brief's wording before anyone approves it (design.md §14, 2026-12-09). */
export default async function EditBriefPage({
  params,
  searchParams,
}: {
  params: Promise<{ briefId: string }>;
  searchParams: Promise<{ back?: string }>;
}) {
  const { briefId } = await params;
  const sp = await searchParams;
  const { ctx, actor } = await requirePage(`/staff/content-review/brief/${briefId}/edit`);
  let d;
  try {
    d = await getBriefForWordingEdit(ctx, actor, briefId);
  } catch (e) {
    if (e instanceof PracticalError) notFound();
    throw e;
  }
  const back = safeNext(sp.back, `/staff/content-review/brief/${briefId}`);
  return (
    <div className={ui.stack}>
      <p className={ui.hint}>
        <Link href={back}>Back to the brief review</Link>
      </p>
      <h1 className={ui.h1} style={{ margin: 0 }}>
        Edit practical brief
      </h1>
      <p className={ui.muted} style={{ margin: 0 }}>
        {d.brief.ref ? `${d.brief.ref} · ` : ""}
        {d.module.code} · {d.brief.mode === "observed" ? "Observed on an assessment day" : "Evidence submission"}
      </p>
      {actor.roles.has("sdp_admin") && !d.locked ? (
        <p className={ui.hint} style={{ margin: 0 }}>
          To add or remove criteria or variants, use <Link href={`/admin/practical/${d.brief.id}`}>the task setup page</Link>.
        </p>
      ) : null}
      {d.locked ? (
        <Alert tone="error">{d.locked}</Alert>
      ) : (
        <BriefEditor
          briefId={d.brief.id}
          title={d.brief.title}
          instructions={d.brief.instructions}
          markingGuide={d.brief.markingGuide}
          criteria={d.criteria}
          variants={d.variants}
          back={back}
        />
      )}
    </div>
  );
}
