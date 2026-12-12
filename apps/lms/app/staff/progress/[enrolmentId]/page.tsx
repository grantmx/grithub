import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import styles from "@/components/learn/learn.module.css";
import ui from "@/components/ui.module.css";
import { AccessDeniedError } from "@/lib/server/auth";
import { requirePage } from "@/lib/server/page";
import { learnerReport } from "@/lib/server/reports";
import { ReissueForm } from "@/app/admin/certificates/CertificateForms";
import { PrintButton } from "./PrintButton";
import { moduleName } from "@/lib/moduleLabel";
import clsx from "clsx";

export const metadata: Metadata = { title: "Progress report" };

const dt = new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium" });
const fmt = (d: Date | null) => (d ? dt.format(d) : "—");

/** Printable per-learner progress report (browser "Save as PDF"), plus CSV. */
export default async function LearnerReportPage({
  params,
}: {
  params: Promise<{ enrolmentId: string }>;
}) {
  const { enrolmentId } = await params;
  const { ctx, actor } = await requirePage(`/staff/progress/${enrolmentId}`);
  let report;
  try {
    report = await learnerReport(ctx, actor, enrolmentId);
  } catch (e) {
    if (e instanceof AccessDeniedError) redirect("/forbidden");
    throw e;
  }

  return (
    <div className={styles.report}>
      <div className={clsx(ui.row, styles.noPrint)}>
        <Link href="/staff/progress">← Learner progress</Link>
        <PrintButton />
        <Link prefetch={false}
          className={ui.secondary}
          href={`/staff/progress/${enrolmentId}/csv`}
          download
        >
          Download CSV
        </Link>
      </div>
      <h1 className={ui.h1}>Progress report: {report.learnerName}</h1>
      <p className={ui.muted}>
        {report.qualificationTitle} · {report.cohortName} ·{" "}
        {report.totals.complete} of {report.totals.sections} sections complete ·
        generated {dt.format(report.generatedAt)}
      </p>
      <table className={styles.reportTable}>
        <caption className={ui.srOnly}>Section-by-section progress</caption>
        <thead>
          <tr>
            <th scope="col">Module</th>
            <th scope="col">Section</th>
            <th scope="col">Status</th>
            <th scope="col">First viewed</th>
            <th scope="col">Completed</th>
            <th scope="col">Check attempts</th>
            <th scope="col">Latest check</th>
          </tr>
        </thead>
        <tbody>
          {report.rows.map((r) => (
            <tr key={`${r.moduleCode}-${r.sectionNo}`}>
              <td>{moduleName(r.moduleCode)}</td>
              <td>
                {r.sectionNo}. {r.sectionTitle}
              </td>
              <td>{r.status}</td>
              <td>{fmt(r.firstViewedAt)}</td>
              <td>{fmt(r.completedAt)}</td>
              <td>{r.checkAttempts}</td>
              <td>
                {r.checkLatestCorrect === null
                  ? "—"
                  : r.checkLatestCorrect
                    ? "Correct"
                    : "Not correct"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {report.finalExam ? (
        <>
          {/* Short courses (ADR-022; design.md §14, 2026-12-06). */}
          <h2 className={ui.h2}>Final exam</h2>
          {report.finalExam.attempts.length === 0 ? (
            <p className={ui.muted}>Not attempted yet. Pass mark {report.finalExam.passMarkPercent}%.</p>
          ) : (
            <table className={styles.reportTable}>
              <caption className={ui.srOnly}>Final exam attempts</caption>
              <thead>
                <tr>
                  <th scope="col">Attempt</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Score</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {report.finalExam.attempts.map((x) => (
                  <tr key={x.attemptNo}>
                    <td>{x.attemptNo}</td>
                    <td>{fmt(x.submittedAt)}</td>
                    <td>{x.percent === null ? "—" : `${x.percent}%`}</td>
                    <td>{x.percent === null ? "In progress" : x.passed ? "Passed" : "Not passed"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h2 className={ui.h2}>Certificate</h2>
          {report.finalExam.certificate ? (
            <div className={ui.stack}>
              <p>
                {report.finalExam.certificate.number} · {report.finalExam.certificate.nameOnCertificate} · issued{" "}
                {fmt(report.finalExam.certificate.issuedAt)}
                {report.finalExam.certificate.version > 1 ? ` · corrected (version ${report.finalExam.certificate.version})` : ""}
              </p>
              {actor.roles.has("sdp_admin") ? (
                <div className={clsx(ui.row, styles.noPrint)}>
                  <Link prefetch={false} className={ui.secondary} href={`/certificates/${report.finalExam.certificate.number}/pdf`} download>
                    Download PDF
                  </Link>
                  <ReissueForm
                    certificateId={report.finalExam.certificate.id}
                    name={report.finalExam.certificate.nameOnCertificate}
                    back={`/staff/progress/${enrolmentId}`}
                  />
                </div>
              ) : null}
            </div>
          ) : (
            <p className={ui.muted}>Not issued yet.</p>
          )}
        </>
      ) : null}
    </div>
  );
}
