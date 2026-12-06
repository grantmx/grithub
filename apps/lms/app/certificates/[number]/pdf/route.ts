import { AccessDeniedError } from "@/lib/server/auth";
import { CertificateError, certificateDocument, verifyPath } from "@/lib/server/certificates";
import { renderCertificatePdf } from "@/lib/server/certificatePdf";
import { evidenceStore } from "@/lib/server/evidenceStore";
import { getActor, getServerCtx } from "@/lib/server/request";

/**
 * GET /certificates/:number/pdf: the certificate as a PDF (design.md L27).
 * The learner may download their own; SDP admins any (audited). Rendered on
 * demand, never stored or cached (it shows the ID number).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ number: string }> }): Promise<Response> {
  const { number } = await params;
  const ctx = await getServerCtx();
  const actor = await getActor(ctx);
  if (!actor) return new Response("Sign in", { status: 401 });
  try {
    const doc = await certificateDocument(ctx, actor, number);
    const signaturePng = doc.signatory?.signatureBlobKey ? await evidenceStore().read(doc.signatory.signatureBlobKey) : null;
    const pdf = await renderCertificatePdf({
      ...doc,
      signatory: doc.signatory ? { name: doc.signatory.name, title: doc.signatory.title } : null,
      signaturePng,
      verifyUrl: `${ctx.config.appUrl}${verifyPath(doc.number)}`,
    });
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${doc.number}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof CertificateError) return new Response("Not found", { status: 404 });
    // Someone else's certificate: the same answer as one that doesn't exist.
    if (e instanceof AccessDeniedError) return new Response("Not found", { status: 404 });
    throw e;
  }
}
