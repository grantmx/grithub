"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AccessDeniedError } from "@/lib/server/auth";
import { InputError, id, text } from "@/lib/server/input";
import { OrderError, markOrderRefunded } from "@/lib/server/orders";
import { getActor, getServerCtx } from "@/lib/server/request";

export type RefundState = { error?: string; success?: string };

/**
 * Mark refunded (after refunding in the PayFast dashboard). SDP admin with a
 * passkey: authorize() in markOrderRefunded, as well as the proxy.
 */
export async function markRefundedAction(_prev: RefundState, form: FormData): Promise<RefundState> {
  const ctx = await getServerCtx();
  let orderId = "";
  let result: { seats: number; enrolments: number };
  try {
    orderId = id(form, "orderId");
    result = await markOrderRefunded(ctx, await getActor(ctx), orderId, text(form, "reason", 500));
  } catch (e) {
    if (e instanceof AccessDeniedError) {
      redirect(e.decision.result === "stepup" ? "/account/passkeys?required=1&next=/admin/orders" : "/forbidden");
    }
    if (e instanceof OrderError || e instanceof InputError) return { error: e.message };
    throw e;
  }
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  return {
    success: `Marked refunded. ${plural(result.seats, "seat")} and ${plural(result.enrolments, "enrolment")} withdrawn.`,
  };
}
