import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ui from "@/components/ui.module.css";
import { bundlePath } from "@/lib/bundleOffer";
import { bundleCourseChoices, getBundleForAdmin } from "@/lib/server/bundles";
import { isUuid } from "@/lib/server/input";
import { requirePage } from "@/lib/server/page";
import { BundleForm } from "../../BundleForm";

export const metadata: Metadata = { title: "Edit bundle" };

/** Edit a bundle (design.md §14, 2026-12-13). */
export default async function EditBundlePage({
  params,
  searchParams,
}: {
  params: Promise<{ bundleId: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { bundleId } = await params;
  if (!isUuid(bundleId)) notFound();
  const { ctx, actor } = await requirePage(`/admin/courses/bundles/${bundleId}/edit`);
  const [b, choices, sp] = await Promise.all([getBundleForAdmin(ctx, actor, bundleId), bundleCourseChoices(ctx, actor), searchParams]);
  if (!b) notFound();
  const initial = sp.error ? { ok: false as const, error: sp.error.slice(0, 300) } : sp.saved ? { ok: true as const, message: "Bundle saved." } : null;
  return (
    <>
      <p className={ui.muted}>
        <Link href="/admin/courses/bundles">Bundles</Link> <span aria-hidden="true">›</span> {b.title}
      </p>
      <div className={ui.spread}>
        <h1 className={ui.h1} style={{ margin: 0 }}>
          {b.title}
        </h1>
        <Link href={bundlePath(b.id)}>{b.status === "active" ? "View bundle page" : "Preview bundle page"}</Link>
      </div>
      {b.warnings.map((w) => (
        <p key={w} className={ui.hint} role="note">
          ⚠ {w}
        </p>
      ))}
      <BundleForm
        bundle={{
          id: b.id,
          title: b.title,
          summary: b.summary,
          published: b.status === "active",
          courseIds: b.courses.map((c) => c.id),
          cover: b.cover,
        }}
        choices={choices}
        initial={initial}
      />
    </>
  );
}
