import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { completeSectionAction } from "@/app/(learn)/actions";
import { Icon } from "@/components/Icon";
import { FacilitatorNotes } from "@/components/comms/learner/FacilitatorNotes";
import { CheckCard } from "@/components/learn/CheckCard";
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
import { SubmitButton } from "@/components/SubmitButton";
import clsx from "clsx";

export const metadata: Metadata = { title: "Section" };

/**
 * Learning page (design.md L7, wireframe approved 2026-11-08): outline,
 * optional featured media, the text, one section check, Mark as completed,
 * Go to next item. Works without JavaScript; JS only adds scroll memory,
 * auto-opening the outline on wide screens, and the media player.
 */
export default async function SectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ sectionId: string }>;
  searchParams: Promise<{
    resume?: string;
    check?: string;
    completed?: string;
  }>;
}) {
  const { sectionId } = await params;
  const sp = await searchParams;
  const { ctx, actor } = await requirePage(`/learn/section/${sectionId}`);

  let page;
  try {
    page = await getSectionPage(ctx, actor, sectionId);
  } catch (e) {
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

          <CheckCard sectionId={sectionId} view={check} notice={sp.check} />

          <div id="complete" className={styles.completeBar}>
            {page.completedAt ? (
              <p
                className={clsx(styles.status, styles.statusDone)}
                role={sp.completed ? "status" : undefined}
              >
                <Icon name="done" /> Section complete
              </p>
            ) : (
              <form action={completeSectionAction}>
                <input type="hidden" name="sectionId" value={sectionId} />
                <SubmitButton
                  type="submit"
                  className={styles.secondary}
                  disabled={!canComplete}
                  aria-describedby={!canComplete ? "complete-hint" : undefined}
                >
                  <Icon name="done" /> Mark as completed
                </SubmitButton>
                {!canComplete ? (
                  <p id="complete-hint" className={styles.hint}>
                    Answer the check question first.
                  </p>
                ) : null}
              </form>
            )}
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

      {page.narration ? (
        <FundisaOrb
          autoplay
          source={{ kind: "narration", narrationId: page.narration.id }}
          label={`Listen to this lesson, ${spokenDuration(page.narration.durationSeconds)}`}
          transcript={page.narration.transcript}
          codingPartner={
            page.qualification.codingPartner
              ? { scope: page.section.id }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}
