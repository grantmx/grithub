import Link from "next/link";
import type { Metadata } from "next";
import ui from "@/components/ui.module.css";
import {
  getCertificateSettings,
  listCertificatesForAdmin,
} from "@/lib/server/certificates";
import { requirePage } from "@/lib/server/page";
import { ReissueForm, SignatoryDialog } from "./CertificateForms";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";

export const metadata: Metadata = { title: "Certificates" };

const dateFmt = new Intl.DateTimeFormat("en-ZA", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Africa/Johannesburg",
});

/**
 * Admin → Certificates (ADR-022; design.md §14, 2026-12-06): the signatory
 * printed on every short-course certificate, and the issued certificates with
 * "Correct name". SDP admins only (passkey).
 */
export default async function CertificatesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { ctx, actor } = await requirePage("/admin/certificates");
  const { q = "" } = await searchParams;
  const [settings, rows] = await Promise.all([
    getCertificateSettings(ctx, actor),
    listCertificatesForAdmin(ctx, actor, q),
  ]);
  return (
    <>
      {/* "Signatory" top right, in line with the title; the form opens in a dialog (design.md §14, 2026-12-06). */}
      <div className={ui.spread}>
        <h1 className={ui.h1} style={{ margin: 0 }}>
          Certificates
        </h1>
        <SignatoryDialog current={settings} />
      </div>
      <p className={ui.hint}>
        Short courses issue a certificate of completion automatically when a
        learner passes the final exam. Accredited qualifications are certified
        by the QCTO, not here.
      </p>
      {settings ? null : (
        <Alert tone="info">
          No signatory yet: certificates print without a name under the
          signature line. Use Signatory to add one.
        </Alert>
      )}

      <section aria-labelledby="issued-heading">
        <h2 id="issued-heading" className={ui.h2}>
          Issued certificates
        </h2>
        <form method="get" className={ui.searchRow} role="search">
          <label htmlFor="q" className={ui.srOnly}>
            Search certificates
          </label>
          <input
            id="q"
            name="q"
            type="search"
            placeholder="Number, name or course"
            defaultValue={q}
            className={ui.input}
            maxLength={100}
          />
          <SubmitButton type="submit" className={ui.secondary}>
            Search
          </SubmitButton>
        </form>
        {rows.length === 0 ? (
          <p className={ui.muted}>
            {q ? "No certificates match." : "No certificates issued yet."}
          </p>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Number</th>
                  <th scope="col">Name on certificate</th>
                  <th scope="col">Course</th>
                  <th scope="col">Issued</th>
                  <th scope="col">
                    <span className={ui.srOnly}>Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link
                        prefetch={false}
                        href={`/certificates/${c.number}/pdf`}
                        download
                      >
                        {c.number}
                      </Link>
                    </td>
                    <td>
                      {c.nameOnCertificate}
                      {c.version > 1 ? (
                        <div className={ui.hint}>
                          Corrected (version {c.version})
                        </div>
                      ) : null}
                    </td>
                    <td>{c.courseTitle}</td>
                    <td>{dateFmt.format(c.issuedAt)}</td>
                    <td>
                      <ReissueForm
                        certificateId={c.id}
                        name={c.nameOnCertificate}
                        back={`/admin/certificates${q ? `?q=${encodeURIComponent(q)}` : ""}`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
