import type { Metadata } from "next";
import Link from "next/link";
import ui from "@/components/ui.module.css";
import { bundleCourseChoices } from "@/lib/server/bundles";
import { requirePage } from "@/lib/server/page";
import { BundleForm } from "../BundleForm";

export const metadata: Metadata = { title: "New bundle" };

/** New bundle (design.md §14, 2026-12-13): created as a draft; publish it from the list. */
export default async function NewBundlePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { ctx, actor } = await requirePage("/admin/courses/bundles/new");
  const [choices, sp] = await Promise.all([bundleCourseChoices(ctx, actor), searchParams]);
  return (
    <>
      <p className={ui.muted}>
        <Link href="/admin/courses/bundles">Bundles</Link> <span aria-hidden="true">›</span> New bundle
      </p>
      <h1 className={ui.h1}>New bundle</h1>
      <BundleForm bundle={null} choices={choices} initial={sp.error ? { ok: false, error: sp.error.slice(0, 300) } : null} />
    </>
  );
}
