"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AccessDeniedError } from "@/lib/server/auth";
import { InputError, id, text } from "@/lib/server/input";
import { PERSON_EMAIL_MAX, PERSON_NAME_MAX } from "@/lib/checkout";
import { ClaimError, movePlace } from "@/lib/server/claims";
import { OrderError, markOrderRefunded } from "@/lib/server/orders";
import { retryReceiptForAdmin } from "@/lib/server/receipts";
import { receiptErrorLabel } from "@/lib/pim";
import { getActor, getServerCtx } from "@/lib/server/request";

export type RefundState = { error?: string; success?: string };

/**
 * Mark refunded (after refunding in the Paystack dashboard). SDP admin with a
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

export type MoveState = { error?: string; success?: string };

/**
 * Move a claimed place to someone else (design.md §14, 2026-12-13, phase 3):
 * withdraws the holder's enrolment from it (progress kept) and emails the new
 * person a claim link. SDP admin with a passkey: authorize() in movePlace.
 */
export async function movePlaceAction(_prev: MoveState, form: FormData): Promise<MoveState> {
  const ctx = await getServerCtx();
  let orderId: string;
  let emailed: boolean;
  try {
    ({ orderId, emailed } = await movePlace(
      ctx,
      await getActor(ctx),
      id(form, "seatId"),
      { name: text(form, "name", PERSON_NAME_MAX + 50), email: text(form, "email", PERSON_EMAIL_MAX + 50) },
      text(form, "reason", 500),
    ));
  } catch (e) {
    if (e instanceof AccessDeniedError) {
      redirect(e.decision.result === "stepup" ? "/account/passkeys?required=1&next=/admin/orders" : "/forbidden");
    }
    if (e instanceof ClaimError || e instanceof InputError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/admin/orders/${orderId}`);
  return {
    success: emailed
      ? "Moved. We've emailed them a link to claim the place."
      : "Moved, but the claim email couldn't be sent just now. The buyer can resend it from their order.",
  };
}

export type ReceiptState = { error?: string; success?: string };

/** Try again on a receipt Please Invoice Me hasn't issued (phase 4). */
export async function retryReceiptAction(_prev: ReceiptState, form: FormData): Promise<ReceiptState> {
  const ctx = await getServerCtx();
  let orderId = "";
  try {
    orderId = id(form, "orderId");
    const outcome = await retryReceiptForAdmin(ctx, await getActor(ctx), orderId);
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${orderId}`);
    return outcome.issued ? { success: `Receipt ${outcome.number} issued.` } : { error: `Still not issued: ${receiptErrorLabel(outcome.error)}.` };
  } catch (e) {
    if (e instanceof AccessDeniedError) {
      redirect(e.decision.result === "stepup" ? "/account/passkeys?required=1&next=/admin/orders" : "/forbidden");
    }
    if (e instanceof InputError) return { error: e.message };
    throw e;
  }
}
