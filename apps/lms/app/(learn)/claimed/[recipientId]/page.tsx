import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import learn from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import ui from "@/components/ui.module.css";
import { getClaimResult } from "@/lib/server/claims";
import { isUuid } from "@/lib/server/input";
import { requirePage } from "@/lib/server/page";

export const metadata: Metadata = { title: "Your place", robots: { index: false } };

/**
 * After claiming a place someone bought you (design.md §14, 2026-12-13,
 * phase 3): what you got, how to start, and any course you already had
 * (that place stays with the buyer to give to someone else).
 */
export default async function ClaimedPage({ params }: { params: Promise<{ recipientId: string }> }) {
  const { recipientId } = await params;
  if (!isUuid(recipientId)) notFound();
  const { ctx, actor } = await requirePage(`/claimed/${recipientId}`);
  const result = await getClaimResult(ctx, actor, recipientId);
  if (!result) notFound();
  const start = (id: string) => {
    const course = `/learn/${id}`;
    // A first short course needs the certificate details first (as Enrol does).
    return actor.setupComplete ? course : `/setup?next=${encodeURIComponent(course)}`;
  };

  return (
    <div className={page.page}>
      <section className={page.panel} aria-labelledby="claimed-h">
        <h1 id="claimed-h" className={ui.h2}>
          {result.claimed.length ? "Your place is ready" : "You already have this"}
        </h1>
        {result.claimed.length ? <p>From {result.buyerName}.</p> : null}
        <ul className={ui.stack}>
          {result.claimed.map((c) => (
            <li key={c.qualificationId}>
              <p>
                <strong>{c.title}</strong>
              </p>
              {c.placed ? (
                <Link href={start(c.qualificationId)} className={learn.button}>
                  {c.kind === "short_course" ? "Start the course" : "Go to programme"}
                </Link>
              ) : (
                <p className={ui.muted}>We&apos;ll be in touch to complete your registration.</p>
              )}
            </li>
          ))}
        </ul>
        {result.returned.length ? (
          <p className={ui.muted}>
            You already have {result.returned.join(", ")}, so {result.returned.length === 1 ? "that place stays" : "those places stay"}{" "}
            with {result.buyerName} to give to someone else.
          </p>
        ) : null}
        <p>
          <Link href="/learn" className={learn.textLink}>
            Go to Learn
          </Link>
        </p>
      </section>
    </div>
  );
}
