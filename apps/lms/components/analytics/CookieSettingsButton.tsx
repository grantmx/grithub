"use client";

import ui from "@/components/ui.module.css";
import { OPEN_SETTINGS_EVENT } from "./Analytics";

export function CookieSettingsButton() {
  return (
    <button type="button" className={ui.secondary} onClick={() => window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT))}>
      Cookie settings
    </button>
  );
}
