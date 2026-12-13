import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PayfastRedirect } from "@/components/orders/PayfastRedirect";
import page from "@/components/page.module.css";
import ui from "@/components/ui.module.css";
import { isUuid } from "@/lib/server/input";
import { checkoutForm, orderPath } from "@/lib/server/orders";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Taking you to PayFast", robots: { index: false } };

/**
 * The hop between Buy and PayFast's hosted payment page: a signed form that
 * posts itself. Only for the buyer's own pending order; anything else goes
 * to the order page, which shows its status.
 */
export default async function PayPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  if (!isUuid(orderId)) notFound();
  const { ctx, actor } = await requirePage(`${orderPath(orderId)}/pay`);
  const form = await checkoutForm(ctx, actor, orderId);
  if (!form) redirect(orderPath(orderId));
  return (
    <div className={page.page}>
      <section className={page.panel} aria-labelledby="pay-h">
        <h1 id="pay-h" className={ui.h2}>
          Taking you to PayFast…
        </h1>
        <p className={ui.muted}>
          You&apos;ll pay on PayFast&apos;s secure page. We never see your card details.
        </p>
        <PayfastRedirect action={form.action} fields={form.fields} />
        <p>
          <Link href={`${orderPath(orderId)}/cancel`} prefetch={false}>
            Cancel
          </Link>
        </p>
      </section>
    </div>
  );
}
