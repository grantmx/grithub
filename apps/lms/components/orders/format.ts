import type { OrderStatus } from "@/lib/server/orders";

/** "14 Dec 2026" in South African time. */
export const orderDate = (d: Date) =>
  new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" }).format(d);

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Waiting for payment",
  paid: "Paid",
  failed: "Payment failed",
  cancelled: "Cancelled",
  refunded: "Refunded",
};
