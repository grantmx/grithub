"use client";

import { useEffect } from "react";
import { type EventParams, track } from "@/lib/analytics";

/** Records one analytics event when the page shows. With `onceKey`, once per browser. */
export function TrackEvent({ name, params, onceKey }: { name: string; params?: EventParams; onceKey?: string }) {
  const json = JSON.stringify(params ?? {});
  useEffect(() => {
    track(name, JSON.parse(json) as EventParams, onceKey);
  }, [name, json, onceKey]);
  return null;
}
