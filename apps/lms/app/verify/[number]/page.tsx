import Link from "next/link";
import type { Metadata } from "next";
import { AuthPage } from "@/components/AuthPage";
import { PublicShell } from "@/components/course/PublicShell";
import ui from "@/components/ui.module.css";
import { CERTIFICATE_BRAND, verifyCertificate } from "@/lib/server/certificates";
import { RateLimitError } from "@/lib/server/ratelimit";
import { getActor, getServerCtx } from "@/lib/server/request";
import { Alert } from "@/components/Alert";

export const metadata: Metadata = {
  title: "Check a certificate",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const dateFmt = new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" });

/**
 * Public certificate check (design.md L28; §14 2026-12-06), opened from the QR
 * code. A minimal card: valid or not found, name, course, date and number.
 * Never the ID number. Rate-limited per IP; not indexed by search engines.
 * TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
 */
async function CertificateCheck({ number, as }: { number: string; as: "main" | "div" }) {
  let result;
  try {
    result = await verifyCertificate(await getServerCtx(), decodeURIComponent(number));
  } catch (e) {
    if (!(e instanceof RateLimitError)) throw e;
    return (
      <AuthPage as={as} title="Check a certificate">
        <Alert role="alert" tone="error">
          Too many checks from this connection. Please try again in a while.
        </Alert>
      </AuthPage>
    );
  }
  if (!result) {
    return (
      <AuthPage as={as} title="No certificate found">
        <p className={ui.muted}>
          There is no {CERTIFICATE_BRAND.issuer} certificate with this number. Check the number on the certificate, or
          scan its QR code again.
        </p>
        <Link href={CERTIFICATE_BRAND.siteUrl}>{CERTIFICATE_BRAND.siteUrl.replace(/^https?:\/\//, "")}</Link>
      </AuthPage>
    );
  }
  return (
    <AuthPage as={as} title="Valid certificate">
      <Alert tone="success" role="status">
        <span aria-hidden="true">✓ </span>This is a genuine {CERTIFICATE_BRAND.issuer} certificate of completion.
      </Alert>
      <dl className={ui.stack} style={{ margin: 0 }}>
        <div>
          <dt className={ui.hint}>Name</dt>
          <dd style={{ margin: 0 }}>
            <strong>{result.name}</strong>
          </dd>
        </div>
        <div>
          <dt className={ui.hint}>Course</dt>
          <dd style={{ margin: 0 }}>{result.courseTitle}</dd>
        </div>
        <div>
          <dt className={ui.hint}>Passed</dt>
          <dd style={{ margin: 0 }}>{dateFmt.format(result.issuedAt)}</dd>
        </div>
        <div>
          <dt className={ui.hint}>Certificate number</dt>
          <dd style={{ margin: 0 }}>{result.number}</dd>
        </div>
      </dl>
      <p className={ui.hint}>{CERTIFICATE_BRAND.disclaimer.replace(/^Certificate of completion\. /, "")}</p>
      <Link href={CERTIFICATE_BRAND.siteUrl}>{CERTIFICATE_BRAND.siteUrl.replace(/^https?:\/\//, "")}</Link>
    </AuthPage>
  );
}

export default async function VerifyPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  // Signed-out visitors get the sidebar too (design.md §14, 2026-12-27).
  if (await getActor(await getServerCtx())) return <CertificateCheck number={number} as="main" />;
  return (
    <PublicShell signInHref="/signin">
      <CertificateCheck number={number} as="div" />
    </PublicShell>
  );
}
