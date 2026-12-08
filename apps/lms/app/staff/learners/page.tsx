import Link from "next/link";
import type { Metadata } from "next";
import ui from "@/components/ui.module.css";
import { listMyLearners } from "@/lib/server/myLearners";
import { requirePage } from "@/lib/server/page";
import { ROLE_LABELS } from "@/lib/staffRoles";

export const metadata: Metadata = { title: "My learners" };

const STATUS: Record<"active" | "completed" | "withdrawn", string> = {
  active: "Active",
  completed: "Completed",
  withdrawn: "Withdrawn",
};

/**
 * Staff → My learners (design.md §14, 2026-12-08): the learners in the
 * cohorts this staff member facilitates, assesses or moderates, one table
 * per cohort. Other staff members are not listed (Admin → People has them).
 */
export default async function MyLearnersPage() {
  const { ctx, actor } = await requirePage("/staff/learners");
  const cohorts = await listMyLearners(ctx, actor);
  const facilitator = actor.roles.has("facilitator");

  return (
    <>
      <h1 className={ui.h1}>My learners</h1>
      {cohorts.length === 0 ? (
        <p className={ui.muted}>
          No learners yet. Learners show here once you&apos;re assigned to a cohort and they enrol.
        </p>
      ) : (
        cohorts.map((c) => (
          <section key={c.id} className={ui.stack} aria-labelledby={`cohort-${c.id}`}>
            <div>
              <h2 id={`cohort-${c.id}`} className={ui.h2} style={{ margin: 0 }}>
                {c.name}
              </h2>
              <p className={ui.muted} style={{ margin: 0 }}>
                {c.qualificationTitle}
                {c.myRoles.length > 0
                  ? ` · You: ${c.myRoles.map((r) => ROLE_LABELS[r].toLowerCase()).join(", ")}`
                  : ""}
                {` · ${c.learners.length} learner${c.learners.length === 1 ? "" : "s"}`}
              </p>
            </div>
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <thead>
                  <tr>
                    <th scope="col">Learner</th>
                    <th scope="col">Enrolment</th>
                    {c.canReport || facilitator ? (
                      <th scope="col">
                        <span className={ui.srOnly}>Links</span>
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {c.learners.map((l) => (
                    <tr key={l.enrolmentId}>
                      <td>{l.name}</td>
                      <td>{STATUS[l.status]}</td>
                      {c.canReport || facilitator ? (
                        <td>
                          {c.canReport ? (
                            <Link href={`/staff/progress/${l.enrolmentId}`}>Progress</Link>
                          ) : null}
                          {c.canReport && c.myRoles.includes("facilitator") ? " · " : null}
                          {c.myRoles.includes("facilitator") ? (
                            <Link href={`/staff/messages/new?enrolment=${l.enrolmentId}`}>Message</Link>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </>
  );
}
