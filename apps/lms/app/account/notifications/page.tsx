import { redirect } from "next/navigation";

/** Email preferences now live on Profile (design.md §14, 2026-11-14). */
export default function EmailPrefsPage() {
  redirect("/profile#email");
}
