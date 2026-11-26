import { redirect } from "next/navigation";

/** QCTO details now live on Profile (design.md §14, 2026-11-14). */
export default function AccountProfilePage() {
  redirect("/profile#details");
}
