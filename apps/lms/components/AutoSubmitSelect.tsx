"use client";

import type { ComponentProps } from "react";

/**
 * A <select> that submits its form as soon as the choice changes, so GET
 * filter forms need no "Show" button. Wrap it in a form with a <noscript>
 * submit button so it still works without JavaScript.
 */
export default function AutoSubmitSelect(
  props: Omit<ComponentProps<"select">, "onChange">,
) {
  return (
    <select
      {...props}
      onChange={(e) => e.currentTarget.form?.requestSubmit()}
    />
  );
}
