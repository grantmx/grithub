import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@/components/Alert";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import { MIN_BUNDLE_COURSES, bundlePath, courseCount } from "@/lib/bundleOffer";
import { formatPrice } from "@/lib/courseOffer";
import { listBundlesForAdmin } from "@/lib/server/bundles";
import { requirePage } from "@/lib/server/page";
import { purchasesOn } from "@/lib/server/orders";
import { CoursesTabs } from "../CoursesTabs";
import styles from "../courses.module.css";
import { setBundlePublishedAction } from "./actions";

export const metadata: Metadata = { title: "Bundles" };

/**
 * Admin → Courses → Bundles (design.md §14, 2026-12-13): SDP admins set up
 * bundles of courses sold together at the sum of their prices. "New bundle"
 * top right; one row per bundle with its courses on sale, price, status and
 * warnings ("Complaints isn't published"), Edit and Publish/Unpublish.
 */
export default async function BundlesPage({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  const { ctx, actor } = await requirePage("/admin/courses/bundles");
  const [list, sp] = await Promise.all([listBundlesForAdmin(ctx, actor), searchParams]);
  const failed = list.find((b) => b.id === sp.error);

  return (
    <>
      <div className={styles.header}>
        <h1 className={ui.h1} style={{ margin: 0 }}>
          Courses
        </h1>
        <Link href="/admin/courses/bundles/new" className={ui.button}>
          New bundle
        </Link>
      </div>
      <CoursesTabs tab="bundles" />
      <p className={ui.hint}>
        A bundle sells several courses in one payment, at the sum of their prices. It is on sale when it is published
        with at least {MIN_BUNDLE_COURSES} courses on sale; courses that are unpublished or lose their price drop out.
      </p>
      {!purchasesOn() ? (
        <p className={ui.hint}>Buying is switched off here (Paystack isn&apos;t configured), so learners don&apos;t see bundles.</p>
      ) : null}
      {sp.done === "published" ? (
        <Alert role="status" tone="success">
          Bundle published.
        </Alert>
      ) : null}
      {sp.done === "unpublished" ? (
        <Alert role="status" tone="success">
          Bundle unpublished.
        </Alert>
      ) : null}
      {sp.error ? (
        <Alert role="alert" tone="error">
          {failed
            ? `${failed.title} couldn't be published: it needs at least ${MIN_BUNDLE_COURSES} courses on sale.`
            : "That couldn't be done. Reload the page and try again."}
        </Alert>
      ) : null}

      {list.length === 0 ? (
        <p className={ui.muted}>No bundles yet. Use New bundle to set one up.</p>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Bundle</th>
                <th scope="col">Courses</th>
                <th scope="col">Price</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className={ui.srOnly}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((b) => (
                <tr key={b.id}>
                  <td>
                    <Link href={bundlePath(b.id)}>{b.title}</Link>
                  </td>
                  <td>
                    {b.sellable.length}
                    {b.courses.length > b.sellable.length ? (
                      <div className={ui.hint}>of {courseCount(b.courses.length)}</div>
                    ) : null}
                  </td>
                  <td>{formatPrice(b.totalCents)}</td>
                  <td>
                    {b.status === "active" ? "Published" : "Draft"}
                    {b.warnings.map((w) => (
                      <div key={w} className={ui.hint} role="note">
                        ⚠ {w}
                      </div>
                    ))}
                  </td>
                  <td>
                    <div className={ui.row}>
                      <Link href={`/admin/courses/bundles/${b.id}/edit`} aria-label={`Edit ${b.title}`}>
                        Edit
                      </Link>
                      <form action={setBundlePublishedAction}>
                        <input type="hidden" name="bundleId" value={b.id} />
                        <input type="hidden" name="publish" value={b.status === "active" ? "0" : "1"} />
                        <SubmitButton type="submit" className={ui.textButton} aria-label={`${b.status === "active" ? "Unpublish" : "Publish"} ${b.title}`}>
                          {b.status === "active" ? "Unpublish" : "Publish"}
                        </SubmitButton>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
