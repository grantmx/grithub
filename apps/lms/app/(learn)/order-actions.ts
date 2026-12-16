"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MAX_PLACES, PERSON_EMAIL_MAX, PERSON_NAME_MAX, type Person, RECEIPT_COMPANY_MAX, checkPeople } from "@/lib/checkout";
import { AccessDeniedError } from "@/lib/server/auth";
import { type CheckoutKind, accountEmail, startCheckout } from "@/lib/server/checkout";
import { ClaimError, claimPlaces, giveToSomeoneElse, resendClaim } from "@/lib/server/claims";
import { InputError, id, optionalText, text } from "@/lib/server/input";
import { OrderError, orderPath } from "@/lib/server/orders";
import { getActor, getServerCtx } from "@/lib/server/request";

export type CheckoutState = {
  error?: string;
  /** Per-row problems, by row index. */
  rowErrors?: Record<number, string>;
  /** What was entered, so the form keeps it. */
  rows?: Person[];
  company?: string;
};

function readRows(form: FormData): Person[] {
  const rows: Person[] = [];
  for (let i = 0; i < MAX_PLACES; i++) {
    const name = optionalText(form, `name_${i}`, PERSON_NAME_MAX + 50);
    const email = optionalText(form, `email_${i}`, PERSON_EMAIL_MAX + 50);
    if (name === undefined && email === undefined) break;
    rows.push({ name: name ?? "", email: email ?? "" });
  }
  return rows;
}

const deniedTo = (e: AccessDeniedError, next: string) =>
  e.decision.result === "setup" ? `/setup?next=${encodeURIComponent(next)}` : `/signin?next=${encodeURIComponent(next)}`;

/**
 * Pay with Paystack on the Who page (design.md §14, 2026-12-13, phase 3).
 * Creates the order (or reuses the buyer's identical pending one) and goes
 * to the page that sends the buyer to Paystack. Problems stay on the Who page.
 */
export async function checkoutAction(_prev: CheckoutState, form: FormData): Promise<CheckoutState> {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  let rows: Person[] = [];
  let company = "";
  let orderId: string;
  let back = "/learn/courses";
  try {
    const kindRaw = text(form, "kind", 10);
    if (kindRaw !== "course" && kindRaw !== "bundle") throw new InputError();
    const kind: CheckoutKind = kindRaw;
    const itemId = id(form, "id");
    back = `/checkout/${kind}/${itemId}`;
    rows = readRows(form);
    company = optionalText(form, "company", RECEIPT_COMPANY_MAX + 50) ?? "";
    if (actor) {
      // Field-by-field messages first; the server checks the same rules again.
      const checked = checkPeople(rows, await accountEmail(ctx, actor.userId));
      if (!checked.ok) return { error: checked.message, rowErrors: checked.rowErrors, rows, company };
    }
    ({ orderId } = await startCheckout(ctx, actor, kind, itemId, rows, undefined, company || null));
  } catch (e) {
    if (e instanceof AccessDeniedError) redirect(deniedTo(e, back));
    if (e instanceof OrderError || e instanceof InputError) return { error: e.message, rows, company };
    throw e;
  }
  redirect(`${orderPath(orderId)}/pay`);
}

/**
 * Claim my place, from the "place waiting" panel on Home or Learn. Problems
 * come back to that page as ?claim=<code> (CLAIM_PANEL_MESSAGES).
 */
export async function claimPlaceAction(form: FormData) {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  const from = text(form, "from", 20) === "/learn" ? "/learn" : "/";
  let recipientId = "";
  try {
    recipientId = id(form, "recipientId");
    await claimPlaces(ctx, actor, recipientId);
  } catch (e) {
    if (e instanceof AccessDeniedError) redirect(deniedTo(e, from));
    if (e instanceof ClaimError) redirect(`${from}?claim=${e.code}`);
    if (e instanceof InputError) redirect(`${from}?claim=other`);
    throw e;
  }
  revalidatePath("/");
  revalidatePath("/learn");
  redirect(`/claimed/${recipientId}`);
}

export type PlaceState = { error?: string; success?: string };

/** Resend email on the buyer's order page: a fresh 30-day link. */
export async function resendClaimAction(_prev: PlaceState, form: FormData): Promise<PlaceState> {
  const ctx = await getServerCtx();
  let orderId = "";
  try {
    orderId = id(form, "orderId");
    await resendClaim(ctx, await getActor(ctx), orderId, id(form, "recipientId"));
  } catch (e) {
    if (e instanceof AccessDeniedError) redirect(deniedTo(e, orderId ? orderPath(orderId) : "/profile"));
    if (e instanceof ClaimError || e instanceof InputError) return { error: e.message };
    throw e;
  }
  revalidatePath(orderPath(orderId));
  return { success: "Sent. The new link works for 30 days; the old one has stopped." };
}

/** Give to someone else on the buyer's order page. */
export async function giveToSomeoneElseAction(_prev: PlaceState, form: FormData): Promise<PlaceState> {
  const ctx = await getServerCtx();
  let orderId = "";
  let emailed: boolean;
  try {
    orderId = id(form, "orderId");
    ({ emailed } = await giveToSomeoneElse(ctx, await getActor(ctx), orderId, id(form, "recipientId"), {
      name: text(form, "name", PERSON_NAME_MAX + 50),
      email: text(form, "email", PERSON_EMAIL_MAX + 50),
    }));
  } catch (e) {
    if (e instanceof AccessDeniedError) redirect(deniedTo(e, orderId ? orderPath(orderId) : "/profile"));
    if (e instanceof ClaimError || e instanceof InputError) return { error: e.message };
    throw e;
  }
  revalidatePath(orderPath(orderId));
  return {
    success: emailed
      ? "Done. We've emailed them a link to claim it; the old link has stopped."
      : "Done, but the email couldn't be sent just now. Use Resend email in a few minutes.",
  };
}
