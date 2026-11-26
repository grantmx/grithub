import { redirect } from "next/navigation";

/** More was folded into the sidebar and Profile (design.md §14, 2026-11-14). */
export default function MorePage() {
  redirect("/profile");
}
