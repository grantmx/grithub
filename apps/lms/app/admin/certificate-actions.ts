"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AccessDeniedError } from "@/lib/server/auth";
import { CertificateError, MAX_SIGNATURE_BYTES, reissueCertificate, saveCertificateSettings } from "@/lib/server/certificates";
import { InputError, id, optionalFile, text } from "@/lib/server/input";
import { getActor, getServerCtx } from "@/lib/server/request";
import type { FormState } from "./actions";

/**
 * Admin → Certificates (ADR-022; design.md §14, 2026-12-06): the signatory
 * and name corrections. `authorize` (SDP admin + passkey) runs in
 * lib/server/certificates.ts.
 */
async function run(back: string, fn: (ctx: Awaited<ReturnType<typeof getServerCtx>>) => Promise<string>): Promise<FormState> {
  const ctx = await getServerCtx();
  let success: string;
  try {
    success = await fn(ctx);
  } catch (e) {
    if (e instanceof AccessDeniedError) {
      redirect(e.decision.result === "stepup" ? `/account/passkeys?required=1&next=${encodeURIComponent(back)}` : "/forbidden");
    }
    if (e instanceof CertificateError || e instanceof InputError) return { error: e.message };
    throw e;
  }
  revalidatePath(back);
  return { success };
}

export async function saveSignatoryAction(_prev: FormState, form: FormData): Promise<FormState> {
  return run("/admin/certificates", async (ctx) => {
    const upload = optionalFile(form, "signature", MAX_SIGNATURE_BYTES);
    const signature = upload ? new Uint8Array(await upload.arrayBuffer()) : null;
    await saveCertificateSettings(ctx, await getActor(ctx), {
      signatoryName: text(form, "signatoryName", 200),
      signatoryTitle: text(form, "signatoryTitle", 200),
      signature,
      removeSignature: text(form, "removeSignature", 5) === "yes",
    });
    return "Saved. New and downloaded certificates use these details.";
  });
}

export async function reissueAction(_prev: FormState, form: FormData): Promise<FormState> {
  const back = text(form, "back", 300).startsWith("/") ? text(form, "back", 300) : "/admin/certificates";
  return run(back, async (ctx) => {
    await reissueCertificate(ctx, await getActor(ctx), id(form, "certificateId"), text(form, "name", 200));
    return "Name corrected. The certificate keeps its number.";
  });
}
