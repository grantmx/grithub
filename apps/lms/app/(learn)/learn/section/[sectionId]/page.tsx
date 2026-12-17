import Link from "next/link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/Icon";
import { FacilitatorNotes } from "@/components/comms/learner/FacilitatorNotes";
import { CheckCard } from "@/components/learn/CheckCard";
import { CompleteControl } from "@/components/learn/CompleteControl";
import { Outline } from "@/components/learn/Outline";
import { ScrollMemory } from "@/components/learn/ScrollMemory";
import { FundisaOrb } from "@/components/learn/FundisaOrb";
import { SectionBody } from "@/components/learn/SectionBody";
import styles from "@/components/learn/learn.module.css";
import { spokenDuration } from "@/lib/fundisa";
import sheet from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import { LearningError, getSectionPage } from "@/lib/server/learning";
import { posterUrl, readMuxConfig } from "@/lib/server/mux";
import { requirePage } from "@/lib/server/page";
import { getCheckView } from "@/lib/server/sectionCheck";
import { notesForSection } from "@/lib/server/sectionNotes";

export const metadata: Metadata = { title: "Section" };

/**
 * Learning page (design.md L7, wireframe approved 2026-11-08): outline,
 * optional featured media, the text, one section check, Mark as completed,
 * Go to next item. Works without JavaScript; JS adds scroll memory,
 * auto-opening the outline on wide screens, the media player, and in-place
 * updates for the check and Mark as completed (no reload, 2026-12-15).
 */
export default async function SectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ sectionId: string }>;
  searchParams: Promise<{ resume?: string }>;
}) {
  const { sectionId } = await params;
  const sp = await searchParams;
  const { ctx, actor } = await requirePage(`/learn/section/${sectionId}`);

  let page;
  try {
    page = await getSectionPage(ctx, actor, sectionId);
  } catch (e) {
    // Monthly groups: before the start or after the close, the course page explains (ADR-025).
    if (
      e instanceof LearningError &&
      (e.code === "group_waiting" || e.code === "group_closed") &&
      e.qualificationId
    ) {
      redirect(`/learn/${e.qualificationId}`);
    }
    if (e instanceof LearningError) notFound();
    throw e;
  }
  const check = page.hasCheck
    ? await getCheckView(ctx, actor, sectionId)
    : ({ state: "none" } as const);
  const notes = await notesForSection(ctx, actor, sectionId);
  const answered = check.state === "result";
  const canComplete = !page.hasCheck || check.state === "none" || answered;

  const mux = readMuxConfig();
  const posters = Object.fromEntries(
    page.media.map((m) => [
      m.id,
      m.kind === "video" && mux && m.playbackId
        ? posterUrl(mux, m.playbackId)
        : null,
    ]),
  );

  return (
    <div className={styles.sectionLayout}>
      <Outline outline={page.outline} currentSectionId={sectionId} />

      <article className={styles.content} aria-labelledby="section-title">
        <ScrollMemory
          sectionId={sectionId}
          resumePercent={sp.resume ? page.scrollPercent : null}
        />
        <PageHero
          art="learn"
          titleId="section-title"
          crumb={
            <>
              <Link
                href={`/learn/${page.qualification.id}`}
                className={styles.textLink}
              >
                {page.module.title}
              </Link>{" "}
              › Section {page.position.index} of {page.position.total}
            </>
          }
          title={page.section.title}
          actions={
            <Link
              href={`/learn/discuss/${page.module.id}`}
              className={styles.textLink}
            >
              Discuss this module <span aria-hidden="true">›</span>
            </Link>
          }
        />

        <div className={sheet.panel}>
          <SectionBody
            media={page.media}
            texts={page.texts}
            posterUrls={posters}
          />

          <FacilitatorNotes notes={notes} />

          <CheckCard sectionId={sectionId} view={check} />

          <div id="complete" className={styles.completeBar}>
            <CompleteControl
              sectionId={sectionId}
              completed={page.completedAt !== null}
              canComplete={canComplete}
            />
            {page.nextId ? (
              <Link
                className={styles.button}
                href={`/learn/section/${page.nextId}`}
              >
                Go to next item <Icon name="next" />
              </Link>
            ) : (
              <Link
                className={styles.button}
                href={`/learn/${page.qualification.id}`}
              >
                Back to programme
              </Link>
            )}
          </div>
        </div>
      </article>

      {/* Fundisa on every lesson: with no audio yet she rests and her
          chat opens when pressed (design.md §14, 2026-12-17). */}
      <FundisaOrb
        autoplay
        source={
          page.narration
            ? { kind: "narration", narrationId: page.narration.id }
            : null
        }
        label={
          page.narration
            ? `Listen to this lesson, ${spokenDuration(page.narration.durationSeconds)}`
            : "Ask Fundisa about this lesson"
        }
        transcript={page.narration?.transcript ?? null}
        chat={{
          scope: page.section.id,
          editor: page.qualification.codingPartner,
        }}
      />
    </div>
  );
}
