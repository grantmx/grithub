"use client";

import { type ComponentProps, useState } from "react";
import { Icon } from "./Icon";
import ui from "./ui.module.css";

export type AlertTone = "success" | "error" | "info";

const TONE: Record<AlertTone, string | undefined> = {
  success: ui.bannerSuccess,
  error: ui.bannerError,
  info: ui.bannerInfo,
};

/**
 * A Material-style alert (design.md, 2026-12-06): tinted box, icon on the
 * left (drawn by the CSS class), × on the right to dismiss it. Success alerts
 * also fade out by themselves after 6 s unless `stay` is set (for result
 * screens whose message carries next steps).
 *
 * Pass `role="status"` for confirmations and `role="alert"` for errors, as
 * before. Renders a <p> by default; use `as="div"` when the content has
 * block elements (lists, several paragraphs).
 */
export function Alert({
  tone,
  stay = false,
  dismissible = true,
  as: Tag = "p",
  className,
  children,
  ...rest
}: {
  tone: AlertTone;
  stay?: boolean;
  dismissible?: boolean;
  as?: "p" | "div";
} & Omit<ComponentProps<"p">, "ref">) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  const toneClass =
    tone === "success" && stay ? ui.bannerSuccessStay : TONE[tone];
  const classes = [
    toneClass,
    dismissible ? ui.alertDismissible : null,
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <Tag className={classes} {...rest}>
      {children}
      {dismissible ? (
        <button
          type="button"
          className={ui.alertClose}
          aria-label="Dismiss"
          title="Dismiss"
          onClick={() => setDismissed(true)}
        >
          <Icon name="close" size={20} />
        </button>
      ) : null}
    </Tag>
  );
}
