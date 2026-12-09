"use client";

import { useLayoutEffect } from "react";

/**
 * After approving one item the page comes back with ?item=<id>&done=… and
 * should start at the top (design.md §14, 2026-12-09). A server action
 * redirect keeps the old scroll position (and the router may scroll again
 * after the new page commits), so the window is scrolled to the top now and
 * on the next two frames. `signal` comes from the server (the approved item's
 * id), so this runs every time the page comes back from an approval.
 */
export function ScrollTopAfterApprove({ signal }: { signal: string | undefined }) {
  useLayoutEffect(() => {
    if (!signal) return;
    const toTop = () => window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    toTop();
    let second = 0;
    const first = requestAnimationFrame(() => {
      toTop();
      second = requestAnimationFrame(toTop);
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [signal]);
  return null;
}
