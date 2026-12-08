import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { CopyLink } from "@/components/learn/CopyLink";
import styles from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { AccessDeniedError } from "@/lib/server/auth";
import { CERTIFICATE_BRAND, CertificateError, certificatePage, certificatePdfPath, verifyPath } from "@/lib/server/certificates";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Your certificate", robots: { index: false, follow: false } };

const dateFmt = new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" });

/**
 * Short course complete (design.md L26; §14 2026-12-06): quiet, like L20. The
 * learner's own certificate (SDP admins may open any, audited).
 * TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
 */
export default async function CertificatePage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const { ctx, actor } = await requirePage(`/certificates/${number}`);
  let c;
  try {
    c = await certificatePage(ctx, actor, number);
  } catch (e) {
    if (e instanceof CertificateError || e instanceof AccessDeniedError) notFound();
    throw e;
  }
  const verifyUrl = `${ctx.config.appUrl}${verifyPath(c.number)}`;
  return (
    <div className={page.page}>
      <section className={page.panel} aria-labelledby="done-title">
        <h1 id="done-title" className={page.panelTitle}>
          <span className={styles.stateDone}>
            <Icon name="done" />
          </span>{" "}
          {c.mine ? "You passed" : `${c.nameOnCertificate} passed`} {c.courseTitle}
          {c.scorePercent !== null ? ` (${c.scorePercent}%)` : ""}
        </h1>
        <p className={styles.muted}>
          {CERTIFICATE_BRAND.title} {c.number} · {dateFmt.format(c.issuedAt)}
          {c.version > 1 ? " · corrected" : ""}
        </p>
        <p>
          <Link prefetch={false} href={certificatePdfPath(c.number)} className={styles.button} download>
            Download certificate (PDF)
          </Link>
        </p>
        {c.mine ? <p className={styles.muted}>We&apos;ve also emailed you a link to this page.</p> : null}
        <p>
          <CopyLink url={verifyUrl} label="Copy verification link" className={styles.secondary} />
        </p>
        <p className={styles.muted}>
          Anyone with this link (or the QR code on the certificate) can check that it&apos;s genuine. It shows your name,
          the course and the date, never your ID number.
        </p>
        <p>
          <Link href="/learn" className={styles.textLink}>
            Browse more short courses <span aria-hidden="true">›</span>
          </Link>
        </p>
      </section>
    </div>
  );
}
