"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AccessDeniedError } from "@/lib/server/auth";
import { BundleError, setBundlePublished } from "@/lib/server/bundles";
import { InputError, id, text } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * Publish / Unpublish on Admin → Courses → Bundles. SDP admin with a passkey
 * (authorize() in setBundlePublished, as well as the proxy). The outcome
 * comes back as ?done= or ?error=<bundle id>.
 */
export async function setBundlePublishedAction(form: FormData) {
  const ctx = await getServerCtx();
  let bundleId = "";
  let publish = false;
  try {
    bundleId = id(form, "bundleId");
    publish = text(form, "publish", 1) === "1";
    await setBundlePublished(ctx, await getActor(ctx), bundleId, publish);
  } catch (e) {
    if (e instanceof AccessDeniedError) {
      redirect(e.decision.result === "stepup" ? "/account/passkeys?required=1&next=/admin/courses/bundles" : "/forbidden");
    }
    if (e instanceof BundleError || e instanceof InputError) redirect(`/admin/courses/bundles?error=${bundleId}`);
    throw e;
  }
  revalidatePath("/admin/courses/bundles");
  revalidatePath("/learn/courses");
  revalidatePath("/learn/courses/bundles");
  revalidatePath(`/bundles/${bundleId}`);
  redirect(`/admin/courses/bundles?done=${publish ? "published" : "unpublished"}`);
}
