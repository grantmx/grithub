import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TextEditor } from "@/components/review/TextEditor";
import ui from "@/components/ui.module.css";
import { safeNext } from "@/lib/access";
import { ReviewError, getTextForEdit } from "@/lib/server/contentReview";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Edit lesson text" };

/** Assessors: edit a lesson's text as a new version (design.md §14, 2026-12-03). */
export default async function EditTextPage({
  params,
  searchParams,
}: {
  params: Promise<{ itemId: string }>;
  searchParams: Promise<{ back?: string }>;
}) {
  const { itemId } = await params;
  const sp = await searchParams;
  const { ctx, actor } = await requirePage(`/staff/content-review/text/${itemId}`);
  let t;
  try {
    t = await getTextForEdit(ctx, actor, itemId);
  } catch (e) {
    if (e instanceof ReviewError) notFound();
    throw e;
  }
  const back = safeNext(sp.back, `/staff/content-review/section/${t.section.id}`);
  return (
    <div className={ui.stack}>
      <p className={ui.hint}>
        <Link href={back}>Back to the lesson review</Link>
      </p>
      <h1 className={ui.h1} style={{ margin: 0 }}>
        Edit lesson text
      </h1>
      <p className={ui.muted} style={{ margin: 0 }}>
        {t.section.ref ? `${t.section.ref} · ` : ""}
        {t.section.title} · editing version {t.item.version}
      </p>
      <TextEditor itemId={t.item.id} version={t.item.version} title={t.item.title} body={t.item.body ?? ""} back={back} />
    </div>
  );
}
