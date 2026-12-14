"use client";

import { useEffect, useRef } from "react";
import ui from "../ui.module.css";

/**
 * Sends the browser on to Paystack's hosted checkout as soon as the page
 * loads (design.md §14: the "Taking you to …" hop). Without JavaScript, or
 * if the browser holds it back, the buyer presses Continue to Paystack.
 */
export function PaystackRedirect({ url }: { url: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    window.location.assign(url);
  }, [url]);
  return (
    <p>
      <a href={url} className={ui.button}>
        Continue to Paystack
      </a>
    </p>
  );
}
