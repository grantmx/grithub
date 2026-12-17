import Link from "next/link";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import {
  previewNarrationAction,
  previewPlaybackAction,
} from "@/app/(learn)/preview/actions";
import { Icon } from "@/components/Icon";
import { Outline } from "@/components/learn/Outline";
import { PreviewCheckCard } from "@/components/learn/PreviewCheckCard";
import { PreviewChip, previewExit } from "@/components/learn/PreviewChip";
import { FundisaOrb } from "@/components/learn/FundisaOrb";
import { SectionBody } from "@/components/learn/SectionBody";
import styles from "@/components/learn/learn.module.css";
import { spokenDuration } from "@/lib/fundisa";
import {
  decodePreviewCheck,
  previewCheckCookie,
} from "@/lib/previewCheckState";
import sheet from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import { isUuid } from "@/lib/server/input";
import { posterUrl, readMuxConfig } from "@/lib/server/mux";
import { requirePage } from "@/lib/server/page";
import {
  PreviewError,
  previewCheck,
  previewSection,
} from "@/lib/server/preview";

export const metadata: Metadata = { title: "Preview lesson" };
export const dynamic = "force-dynamic";

/**
 * Course preview, one lesson (design.md §14, 2026-12-06): the learner's page
 * (outline, media, narration, text, check) with nothing saved. No "Mark as
 * completed", no progress, no scroll memory, no facilitator notes or
 * discussion link (those belong to a cohort). "Go to next item" never waits
 * for the check.
 */
export default async function PreviewSectionPage({
  params,
}: {
  params: Promise<{ sectionId: string }>;
}) {
  const { sectionId } = await params;
  const { ctx, actor } = await requirePage(`/preview/section/${sectionId}`);
  if (!isUuid(sectionId)) notFound();

  let page;
  try {
    page = await previewSection(ctx, actor, sectionId);
  } catch (e) {
    if (e instanceof PreviewError) notFound();
    throw e;
  }
  const check = page.hasCheck
    ? await previewCheck(
        ctx,
        actor,
        sectionId,
        // The card's state, kept per lesson by previewCheckAction (no query string, so no reload).
        decodePreviewCheck(
          (await cookies()).get(previewCheckCookie(sectionId))?.value,
        ),
      )
    : ({ state: "none" } as const);

  const mux = readMuxConfig();
  const posters = Object.fromEntries(
    page.media.map((m) => [
      m.id,
      m.kind === "video" && mux && m.playbackId
        ? posterUrl(mux, m.playbackId)
        : null,
    ]),
  );
  const exit = previewExit(actor, page.qualification.id);

  return (
    <div className={styles.sectionLayout}>
      <Outline
        outline={page.outline}
        currentSectionId={sectionId}
        basePath="/preview/section"
        showProgress={false}
      />

      <article className={styles.content} aria-labelledby="section-title">
        <PageHero
          art="learn"
          titleId="section-title"
          crumb={
            <>
              <Link
                href={`/preview/${page.qualification.id}`}
                className={styles.textLink}
              >
                {page.module.title}
              </Link>{" "}
              › Section {page.position.index} of {page.position.total}
            </>
          }
          title={
            <>
              {page.section.title}
              <PreviewChip />
            </>
          }
          actions={
            <Link href={exit.href} className={styles.textLink}>
              {exit.label} <span aria-hidden="true">›</span>
            </Link>
          }
        />

        <div className={sheet.panel}>
          {page.unapprovedItems > 0 ? (
            <p className={styles.hint} role="note">
              Not approved yet: learners won&apos;t see{" "}
              {page.unapprovedItems === 1
                ? "this text"
                : "some of this content"}{" "}
              until an assessor and a moderator approve it in Content review.
            </p>
          ) : null}
          <SectionBody
            media={page.media}
            texts={page.texts}
            posterUrls={posters}
            playbackAction={previewPlaybackAction}
          />

          <PreviewCheckCard sectionId={sectionId} view={check} />

          <div id="complete" className={styles.completeBar}>
            {page.nextId ? (
              <Link
                className={styles.button}
                href={`/preview/section/${page.nextId}`}
              >
                Go to next item <Icon name="next" />
              </Link>
            ) : (
              <Link
                className={styles.button}
                href={`/preview/${page.qualification.id}`}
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
            ? {
                kind: "narration",
                narrationId: page.narration.id,
                action: previewNarrationAction,
              }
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
