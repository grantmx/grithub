"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";

/**
 * After approving one item the page comes back with ?item=<id>&done=… and
 * should start at the top (design.md §14, 2026-12-09). A server action
 * redirect keeps the old scroll position and may skip the #review-top anchor,
 * so the window is scrolled here, once per approval.
 */
export function ScrollTopAfterApprove() {
  const params = useSearchParams();
  const item = params.get("item");
  const done = params.get("done");
  useEffect(() => {
    if (item && done) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [item, done]);
  return null;
}
