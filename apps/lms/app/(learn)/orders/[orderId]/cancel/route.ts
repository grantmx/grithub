import { redirect } from "next/navigation";
import { isUuid } from "@/lib/server/input";
import { cancelOwnOrder, orderPath } from "@/lib/server/orders";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * Paystack's cancel action (metadata.cancel_action): the buyer left
 * Paystack's page without paying. Their pending
 * order is cancelled (a later payment for it is still accepted) and the
 * order page says so.
 */
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  if (!isUuid(orderId)) redirect("/profile#orders");
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  if (!actor) redirect(`/signin?next=${encodeURIComponent(orderPath(orderId))}`);
  await cancelOwnOrder(ctx, actor, orderId);
  redirect(orderPath(orderId));
}
