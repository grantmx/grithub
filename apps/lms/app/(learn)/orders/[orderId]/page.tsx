import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TrackEvent } from "@/components/analytics/TrackEvent";
import { Alert } from "@/components/Alert";
import learn from "@/components/learn/learn.module.css";
import { OrderStatusPoller } from "@/components/orders/OrderStatusPoller";
import { PeopleList } from "@/components/orders/PeopleList";
import { PersonActions } from "@/components/orders/PersonActions";
import { ORDER_STATUS_LABEL, orderDate } from "@/components/orders/format";
import page from "@/components/page.module.css";
import ui from "@/components/ui.module.css";
import { coursePath, formatPrice } from "@/lib/courseOffer";
import { isUuid } from "@/lib/server/input";
import { type OrderLineView, getOwnOrder, orderPath } from "@/lib/server/orders";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

const PURCHASE_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * The buyer's order (PayFast's return URL; design.md §14, 2026-12-13). It
 * shows the status the ITN recorded and never marks anything paid itself.
 * While waiting it refreshes every 3 seconds for up to 2 minutes.
 */
export default async function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  if (!isUuid(orderId)) notFound();
  const { ctx, actor } = await requirePage(orderPath(orderId));
  const order = await getOwnOrder(ctx, actor, orderId);
  if (!order) notFound();

  return (
    <div className={page.page}>
      {/* A sale counts when the ITN has marked it paid; old orders opened later don't. */}
      {order.status === "paid" && order.paidAt && ctx.now().getTime() - order.paidAt.getTime() < PURCHASE_WINDOW_MS ? (
        <TrackEvent
          name="purchase"
          onceKey={`purchase:${order.reference}`}
          params={{
            transaction_id: order.reference,
            currency: "ZAR",
            value: order.totalCents / 100,
            items: order.lines.map((l) => ({
              item_id: l.qualificationId,
              item_name: l.title,
              price: l.unitCents / 100,
              quantity: l.quantity,
            })),
          }}
        />
      ) : null}
      <section className={page.panel} aria-labelledby="order-h">
        <p className={ui.muted}>
          <Link href="/profile#orders">Your orders</Link> <span aria-hidden="true">›</span> {order.reference}
        </p>
        <h1 id="order-h" className={ui.h2}>
          Order {order.reference}
        </h1>

        {order.status === "pending" ? <OrderStatusPoller /> : null}
        {order.status === "paid" && order.paidAt ? (
          <Alert role="status" tone="success" stay dismissible={false}>
            Paid on {orderDate(order.paidAt)}. Thank you! We&apos;ve emailed you a confirmation.
          </Alert>
        ) : null}
        {/* GRIT Hub's receipt from Please Invoice Me (design.md §14, 2026-12-13, phase 4). */}
        {(order.status === "paid" || order.status === "refunded") && order.receipt ? (
          <p>
            <a href={order.receipt.url} target="_blank" rel="noopener noreferrer" className={learn.button}>
              View receipt <span className={ui.srOnly}>{order.receipt.number} (opens in a new tab)</span>
            </a>
          </p>
        ) : order.status === "paid" ? (
          <p className={ui.muted}>Your receipt will appear here shortly.</p>
        ) : null}
        {order.status === "cancelled" ? (
          <Alert role="status" tone="info" stay dismissible={false}>
            Payment cancelled. You haven&apos;t been charged.
          </Alert>
        ) : null}
        {order.status === "failed" ? (
          <Alert role="alert" tone="error" stay dismissible={false}>
            The payment didn&apos;t go through. You haven&apos;t been charged.
          </Alert>
        ) : null}
        {order.status === "refunded" && order.refundedAt ? (
          <Alert role="status" tone="info" stay dismissible={false}>
            Refunded on {orderDate(order.refundedAt)}.
          </Alert>
        ) : null}

        <ul className={ui.stack}>
          {order.lines.map((l) => (
            <li key={l.qualificationId}>
              <p>
                <strong>{l.title}</strong>
                {l.quantity > 1 ? ` × ${l.quantity}` : ""} · {formatPrice(l.unitCents * l.quantity)}
                {l.bundleTitle ? <span className={ui.muted}> · in the {l.bundleTitle} bundle</span> : null}
              </p>
              <LineNext line={l} status={order.status} setupComplete={actor.setupComplete} />
            </li>
          ))}
        </ul>

        {order.people.length ? (
          <section aria-labelledby="people-h" className={ui.stack}>
            <h2 id="people-h" className={page.panelTitle}>
              Who it&apos;s for
            </h2>
            {order.status === "paid" ? (
              <p className={ui.muted}>
                Each person claims their place from the email we sent them, signing in with that email. A course someone
                already has stays with you to give to someone else.
              </p>
            ) : null}
            <PeopleList
              people={order.people}
              now={ctx.now()}
              actions={(p) =>
                p.canResend || p.canGive ? (
                  <PersonActions
                    orderId={order.id}
                    recipientId={p.recipientId}
                    name={p.name}
                    canResend={p.canResend}
                    canGive={p.canGive}
                  />
                ) : null
              }
            />
          </section>
        ) : null}

        <dl className={ui.stack}>
          <div>
            <dt className={ui.muted}>Total</dt>
            <dd>{formatPrice(order.totalCents)}</dd>
          </div>
          <div>
            <dt className={ui.muted}>Status</dt>
            <dd>{ORDER_STATUS_LABEL[order.status]}</dd>
          </div>
          <div>
            <dt className={ui.muted}>Ordered</dt>
            <dd>{orderDate(order.createdAt)}</dd>
          </div>
          {order.paymentReference ? (
            <div>
              <dt className={ui.muted}>Payment reference</dt>
              <dd>{order.paymentReference}</dd>
            </div>
          ) : null}
        </dl>
      </section>
    </div>
  );
}

/** What to do next with one item, once the order is settled. */
function LineNext({ line, status, setupComplete }: { line: OrderLineView; status: string; setupComplete: boolean }) {
  if (status === "cancelled" || status === "failed") {
    return (
      <Link href={coursePath(line.qualificationId)} className={learn.textLink}>
        Back to the course
      </Link>
    );
  }
  if (status !== "paid") return null;
  // Only the buyer's own place: the people they bought for are listed below.
  const mine = line.seats.filter((s) => s.recipientId === null);
  if (mine.length === 0) return null;
  const placed = mine.some((s) => s.status === "placed");
  if (placed) {
    const course = `/learn/${line.qualificationId}`;
    // A first short course needs the certificate details first (as Enrol does).
    const href = setupComplete ? course : `/setup?next=${encodeURIComponent(course)}`;
    return (
      <Link href={href} className={learn.button}>
        {line.kind === "short_course" ? "Start the course" : "Go to programme"}
      </Link>
    );
  }
  return (
    <p className={ui.muted}>
      Paid — we&apos;ll be in touch to complete your registration.
    </p>
  );
}
