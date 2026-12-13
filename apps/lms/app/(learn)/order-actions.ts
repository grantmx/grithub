"use server";

import { redirect } from "next/navigation";
import { coursePath } from "@/lib/courseOffer";
import { AccessDeniedError } from "@/lib/server/auth";
import { InputError, id } from "@/lib/server/input";
import { bundlePath } from "@/lib/bundleOffer";
import { startBundleOrder } from "@/lib/server/bundles";
import { OrderError, orderPath, startCourseOrder } from "@/lib/server/orders";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * Buy · R450 on a course page (design.md §14, 2026-12-13: straight to
 * PayFast). Creates the order (or reuses the buyer's pending one) and goes
 * to the page that posts it to PayFast. Problems come back to the course
 * page as ?buy=<code> (BUY_MESSAGES).
 */
export async function buyCourseAction(form: FormData) {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  let qualificationId = "";
  try {
    qualificationId = id(form, "qualificationId");
  } catch {
    redirect("/learn/browse");
  }
  if (!actor) redirect(`/signin?next=${encodeURIComponent(coursePath(qualificationId))}`);
  let orderId: string;
  try {
    ({ orderId } = await startCourseOrder(ctx, actor, qualificationId));
  } catch (e) {
    if (e instanceof AccessDeniedError)
      redirect(e.decision.result === "setup" ? "/setup" : "/signin");
    if (e instanceof OrderError || e instanceof InputError) {
      const code = e instanceof OrderError && e.code !== "other" ? e.code : "unavailable";
      redirect(`${coursePath(qualificationId)}?buy=${code}#enrol`);
    }
    throw e;
  }
  redirect(`${orderPath(orderId)}/pay`);
}

/**
 * Buy · R1 350 on a bundle page (design.md §14, 2026-12-13): the courses the
 * buyer doesn't have yet, straight to PayFast. Problems come back to the
 * bundle page as ?buy=<code>.
 */
export async function buyBundleAction(form: FormData) {
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  let bundleId = "";
  try {
    bundleId = id(form, "bundleId");
  } catch {
    redirect("/learn/browse");
  }
  if (!actor) redirect(`/signin?next=${encodeURIComponent(bundlePath(bundleId))}`);
  let orderId: string;
  try {
    ({ orderId } = await startBundleOrder(ctx, actor, bundleId));
  } catch (e) {
    if (e instanceof AccessDeniedError)
      redirect(e.decision.result === "setup" ? "/setup" : "/signin");
    if (e instanceof OrderError || e instanceof InputError) {
      const code = e instanceof OrderError && e.code !== "other" ? e.code : "unavailable";
      redirect(`${bundlePath(bundleId)}?buy=${code}#buy`);
    }
    throw e;
  }
  redirect(`${orderPath(orderId)}/pay`);
}
