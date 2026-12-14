import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ORDER_STATUS_LABEL, orderDate } from "@/components/orders/format";
import ui from "@/components/ui.module.css";
import { formatPrice } from "@/lib/courseOffer";
import { isUuid } from "@/lib/server/input";
import { getOrderForAdmin } from "@/lib/server/orders";
import { requirePage } from "@/lib/server/page";
import { PeopleList } from "@/components/orders/PeopleList";
import { MoveDialog } from "../MoveDialog";
import { RefundDialog } from "../RefundDialog";
import { RetryReceipt } from "../RetryReceipt";
import { receiptErrorLabel } from "@/lib/pim";

export const metadata: Metadata = { title: "Order" };

const SEAT_LABEL = {
  unclaimed: "Not claimed yet",
  claimed: "Waiting for a cohort",
  placed: "Enrolled",
  withdrawn: "Withdrawn",
} as const;

/**
 * One order for SDP admins: what was bought, the payment reference, seats, who
 * each place is for (Move on claimed places), and Mark refunded.
 */
export default async function AdminOrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  if (!isUuid(orderId)) notFound();
  const { ctx, actor } = await requirePage(`/admin/orders/${orderId}`);
  const o = await getOrderForAdmin(ctx, actor, orderId);
  if (!o) notFound();
  const seats = o.lines.flatMap((l) => l.seats);
  const live = seats.filter((s) => s.status !== "withdrawn");
  const enrolled = live.filter((s) => s.status === "placed").length;
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

  return (
    <>
      <p className={ui.muted}>
        <Link href="/admin/orders">Orders</Link> <span aria-hidden="true">›</span> {o.reference}
      </p>
      <div className={ui.spread}>
        <h1 className={ui.h1} style={{ margin: 0 }}>
          Order {o.reference}
        </h1>
        {o.status === "paid" ? (
          <RefundDialog
            orderId={o.id}
            reference={o.reference}
            amount={formatPrice(o.totalCents)}
            withdraws={`${plural(enrolled, "enrolment")} and ${plural(live.length, "seat")}`}
            receiptNumber={o.receipt?.number ?? null}
          />
        ) : null}
      </div>

      <dl className={ui.stack}>
        <div>
          <dt className={ui.hint}>Status</dt>
          <dd>{ORDER_STATUS_LABEL[o.status]}</dd>
        </div>
        <div>
          <dt className={ui.hint}>Buyer</dt>
          <dd>
            {o.buyer.name} · {o.buyer.email}
          </dd>
        </div>
        <div>
          <dt className={ui.hint}>Total</dt>
          <dd>{formatPrice(o.totalCents)}</dd>
        </div>
        <div>
          <dt className={ui.hint}>Ordered</dt>
          <dd>{orderDate(o.createdAt)}</dd>
        </div>
        {o.paidAt ? (
          <div>
            <dt className={ui.hint}>Paid</dt>
            <dd>{orderDate(o.paidAt)}</dd>
          </div>
        ) : null}
        {o.paymentReference ? (
          <div>
            <dt className={ui.hint}>Payment reference</dt>
            <dd>{o.paymentReference}</dd>
          </div>
        ) : null}
        {o.paidAt ? (
          <div>
            <dt className={ui.hint}>Receipt</dt>
            <dd>
              {o.receipt ? (
                <>
                  <a href={o.receipt.url} target="_blank" rel="noopener noreferrer">
                    {o.receipt.number}
                    <span className={ui.srOnly}> (opens in a new tab)</span>
                  </a>
                  {o.status === "refunded" ? " (order refunded)" : ""}
                </>
              ) : (
                <>
                  Not issued yet: {receiptErrorLabel(o.receiptAdmin.error)}
                  {o.receiptAdmin.lastAttemptAt ? ` (last tried ${orderDate(o.receiptAdmin.lastAttemptAt)})` : ""}
                  {o.status === "paid" ? <RetryReceipt orderId={o.id} /> : null}
                </>
              )}
              {o.receiptAdmin.company ? <div className={ui.hint}>Company on the receipt: {o.receiptAdmin.company}</div> : null}
            </dd>
          </div>
        ) : null}
        {o.refundedAt ? (
          <div>
            <dt className={ui.hint}>Refunded</dt>
            <dd>
              {orderDate(o.refundedAt)}
              {o.refundReason ? ` · ${o.refundReason}` : ""}
            </dd>
          </div>
        ) : null}
      </dl>

      <div className={ui.tableWrap}>
        <table className={ui.table}>
          <thead>
            <tr>
              <th scope="col">Course</th>
              <th scope="col">Kind</th>
              <th scope="col">Price</th>
              <th scope="col">Seats</th>
            </tr>
          </thead>
          <tbody>
            {o.lines.map((l) => (
              <tr key={l.qualificationId}>
                <td>
                  {l.title}
                  {l.bundleTitle ? <div className={ui.hint}>In the {l.bundleTitle} bundle</div> : null}
                </td>
                <td>{l.kind === "short_course" ? "Short course" : "Accredited"}</td>
                <td>
                  {formatPrice(l.unitCents)}
                  {l.quantity > 1 ? ` × ${l.quantity}` : ""}
                </td>
                <td>{l.seats.length ? l.seats.map((s) => SEAT_LABEL[s.status]).join(", ") : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {o.myPlaces.length ? (
        <section aria-labelledby="buyer-places" className={ui.stack}>
          <h2 id="buyer-places" className={ui.h2}>
            {o.buyer.name}&apos;s own places
          </h2>
          <ul className={ui.stack}>
            {o.myPlaces.map((pl) => (
              <li key={pl.seatId}>
                {pl.title} · {SEAT_LABEL[pl.status]}
                {o.status === "paid" && (pl.status === "claimed" || pl.status === "placed") ? (
                  <> <MoveDialog seatId={pl.seatId} course={pl.title} holder={o.buyer.name} /></>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {o.people.length ? (
        <section aria-labelledby="people-h" className={ui.stack}>
          <h2 id="people-h" className={ui.h2}>
            Bought for
          </h2>
          <PeopleList
            people={o.people}
            now={ctx.now()}
            showReason
            placeAction={(pl, p) =>
              o.status === "paid" && pl.status === "claimed" ? <MoveDialog seatId={pl.seatId} course={pl.title} holder={p.name} /> : null
            }
          />
        </section>
      ) : null}
    </>
  );
}
