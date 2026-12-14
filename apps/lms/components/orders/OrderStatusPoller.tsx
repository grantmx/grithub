"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * While an order waits for Paystack's confirmation, refresh the order page
 * every 3 seconds for up to 2 minutes (design.md §14, 2026-12-13), then say
 * it's taking longer than usual.
 */
export function OrderStatusPoller({ every = 3000, forMs = 120_000 }: { every?: number; forMs?: number }) {
  const router = useRouter();
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started >= forMs) {
        clearInterval(timer);
        setTimedOut(true);
        return;
      }
      router.refresh();
    }, every);
    return () => clearInterval(timer);
  }, [router, every, forMs]);
  return (
    <p role="status">
      {timedOut
        ? "This is taking longer than usual. We'll email you when it's confirmed."
        : "Confirming your payment with Paystack…"}
    </p>
  );
}
