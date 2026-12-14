import type { Metadata } from "next";
import Link from "next/link";
import { ORDER_STATUS_LABEL, orderDate } from "@/components/orders/format";
import ui from "@/components/ui.module.css";
import { formatPrice } from "@/lib/courseOffer";
import { type OrderStatus, listOrdersForAdmin, listPaidSeats, purchasesOn } from "@/lib/server/orders";
import { requirePage } from "@/lib/server/page";
import { readPimConfig, receiptErrorLabel } from "@/lib/pim";
import { listStuckReceipts } from "@/lib/server/receipts";

export const metadata: Metadata = { title: "Orders" };

const FILTERS: (OrderStatus | "all")[] = ["all", "paid", "pending", "refunded", "cancelled", "failed"];
const FILTER_LABEL: Record<OrderStatus | "all", string> = { all: "All", ...ORDER_STATUS_LABEL };

/**
 * Admin → Orders (design.md §14, 2026-12-13): paid seats waiting for staff
 * first (accredited programmes: collect the QCTO details, then enrol the
 * learner in a cohort, which places the seat), then receipts Please Invoice
 * Me hasn't issued yet (phase 4), then every order.
 */
export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { ctx, actor } = await requirePage("/admin/orders");
  const { status: raw } = await searchParams;
  const status = FILTERS.find((f) => f === raw && f !== "all") as OrderStatus | undefined;
  const [seats, stuck, orders] = await Promise.all([
    listPaidSeats(ctx, actor),
    listStuckReceipts(ctx, actor),
    listOrdersForAdmin(ctx, actor, { status }),
  ]);
  const href = (f: OrderStatus | "all") => (f === "all" ? "/admin/orders" : `/admin/orders?status=${f}`);

  return (
    <>
      <h1 className={ui.h1}>Orders</h1>
      {!purchasesOn() ? (
        <p className={ui.hint}>
          Buying courses is switched off: Paystack isn&apos;t configured for this environment.
        </p>
      ) : null}

      <section aria-labelledby="seats-h">
        <h2 id="seats-h" className={ui.h2}>
          Paid seats waiting ({seats.length})
        </h2>
        {seats.length === 0 ? (
          <p className={ui.muted}>Nobody is waiting. Paid seats appear here until the learner is enrolled in a cohort.</p>
        ) : (
          <>
            <p className={ui.hint}>
              Contact each learner, collect their QCTO details, then enrol them in a cohort of the programme (Admin →
              Cohorts or People). The seat then leaves this list by itself. If they can&apos;t be placed, refund them in
              Paystack and mark the order refunded.
            </p>
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <thead>
                  <tr>
                    <th scope="col">Learner</th>
                    <th scope="col">Programme</th>
                    <th scope="col">Paid</th>
                    <th scope="col">Order</th>
                  </tr>
                </thead>
                <tbody>
                  {seats.map((s) => (
                    <tr key={s.seatId}>
                      <td>
                        {s.learnerName}
                        <div className={ui.hint}>{s.learnerEmail}</div>
                      </td>
                      <td>{s.title}</td>
                      <td>{s.paidAt ? orderDate(s.paidAt) : "—"}</td>
                      <td>
                        <Link href={`/admin/orders/${s.orderId}`}>{s.reference}</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="receipts-h">
        <h2 id="receipts-h" className={ui.h2}>
          Receipts not issued ({stuck.length})
        </h2>
        {!readPimConfig() ? (
          <p className={ui.hint}>Please Invoice Me isn&apos;t configured for this environment (PIM_URL and PIM_API_KEY).</p>
        ) : null}
        {stuck.length === 0 ? (
          <p className={ui.muted}>Every paid order has its receipt.</p>
        ) : (
          <>
            <p className={ui.hint}>
              We try right after payment and again every night. Open an order to see why and to try again.
            </p>
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <thead>
                  <tr>
                    <th scope="col">Order</th>
                    <th scope="col">Buyer</th>
                    <th scope="col">Paid</th>
                    <th scope="col">Why</th>
                  </tr>
                </thead>
                <tbody>
                  {stuck.map((r) => (
                    <tr key={r.orderId}>
                      <td>
                        <Link href={`/admin/orders/${r.orderId}`}>{r.reference}</Link>
                      </td>
                      <td>{r.buyerName}</td>
                      <td>{r.paidAt ? orderDate(r.paidAt) : "—"}</td>
                      <td>
                        {receiptErrorLabel(r.error)}
                        {r.attempts ? <div className={ui.hint}>{r.attempts === 1 ? "1 try" : `${r.attempts} tries`}</div> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="orders-h">
        <div className={ui.spread}>
          <h2 id="orders-h" className={ui.h2}>
            All orders
          </h2>
          <nav aria-label="Filter by status" className={ui.chips}>
            {FILTERS.map((f) => (
              <Link
                key={f}
                href={href(f)}
                className={(status ?? "all") === f ? ui.chipActive : ui.chip}
                aria-current={(status ?? "all") === f ? "true" : undefined}
              >
                {FILTER_LABEL[f]}
              </Link>
            ))}
          </nav>
        </div>
        {orders.length === 0 ? (
          <p className={ui.muted}>No orders{status ? ` with status “${FILTER_LABEL[status]}”` : ""}.</p>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Date</th>
                  <th scope="col">Buyer</th>
                  <th scope="col">Items</th>
                  <th scope="col">Total</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <Link href={`/admin/orders/${o.id}`}>{o.reference}</Link>
                    </td>
                    <td>{orderDate(o.createdAt)}</td>
                    <td>{o.buyerName}</td>
                    <td>{o.items}</td>
                    <td>{formatPrice(o.totalCents)}</td>
                    <td>{ORDER_STATUS_LABEL[o.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
