import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ui from "@/components/ui.module.css";
import {
  listCoursesForAdmin,
  listInterestedLearners,
} from "@/lib/server/catalogue";
import { isUuid } from "@/lib/server/input";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Interested learners" };

const dateFmt = new Intl.DateTimeFormat("en-ZA", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Africa/Johannesburg",
});

/** Learners who tapped "I'm interested" on one course (SDP admin only). */
export default async function InterestedLearnersPage({
  params,
}: {
  params: Promise<{ qualificationId: string }>;
}) {
  const { qualificationId } = await params;
  const { ctx, actor } = await requirePage(`/admin/courses/${qualificationId}`);
  if (!isUuid(qualificationId)) notFound();
  const course = (await listCoursesForAdmin(ctx)).find(
    (c) => c.id === qualificationId,
  );
  if (!course) notFound();
  const learners = await listInterestedLearners(ctx, actor, qualificationId);
  return (
    <>
      <p>
        <Link href="/admin/courses">← Courses</Link>
      </p>
      <h1 className={ui.h1}>Interested in {course.title}</h1>
      {learners.length === 0 ? (
        <p className={ui.muted}>Nobody has registered interest yet.</p>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Learner</th>
                <th scope="col">Interested since</th>
              </tr>
            </thead>
            <tbody>
              {learners.map((l) => (
                <tr key={l.userId}>
                  <td>
                    <Link href={`/admin/people/${l.userId}/profile`}>
                      {l.name}
                    </Link>
                  </td>
                  <td>{dateFmt.format(l.registeredAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
