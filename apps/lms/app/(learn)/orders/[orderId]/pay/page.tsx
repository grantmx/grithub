import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PaystackRedirect } from "@/components/orders/PaystackRedirect";
import page from "@/components/page.module.css";
import ui from "@/components/ui.module.css";
import { isUuid } from "@/lib/server/input";
import { orderPath, startPayment } from "@/lib/server/orders";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Taking you to Paystack", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * The hop between Buy and Paystack's hosted checkout: starts a Paystack
 * transaction for the order as stored, then sends the browser on. Only for
 * the buyer's own pending order; anything else goes to the order page,
 * which shows its status.
 */
export default async function PayPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  if (!isUuid(orderId)) notFound();
  const { ctx, actor } = await requirePage(`${orderPath(orderId)}/pay`);
  let payment: { url: string } | null;
  try {
    payment = await startPayment(ctx, actor, orderId);
  } catch (e) {
    console.error(`[paystack] checkout not started: ${(e as Error).message}`);
    return (
      <div className={page.page}>
        <section className={page.panel} aria-labelledby="pay-h">
          <h1 id="pay-h" className={ui.h2}>
            We couldn&apos;t reach Paystack
          </h1>
          <p className={ui.muted}>You haven&apos;t been charged. Please try again in a minute.</p>
          <p>
            <Link href={`${orderPath(orderId)}/pay`} prefetch={false} className={ui.button}>
              Try again
            </Link>
          </p>
          <p>
            <Link href={orderPath(orderId)} prefetch={false}>
              Back to your order
            </Link>
          </p>
        </section>
      </div>
    );
  }
  if (!payment) redirect(orderPath(orderId));
  return (
    <div className={page.page}>
      <section className={page.panel} aria-labelledby="pay-h">
        <h1 id="pay-h" className={ui.h2}>
          Taking you to Paystack…
        </h1>
        <p className={ui.muted}>
          You&apos;ll pay on Paystack&apos;s secure page. We never see your card details.
        </p>
        <PaystackRedirect url={payment.url} />
        <p>
          <Link href={`${orderPath(orderId)}/cancel`} prefetch={false}>
            Cancel
          </Link>
        </p>
      </section>
    </div>
  );
}
