import type { NarrationGrant } from "@/app/(learn)/actions";
import { Markdown } from "@/lib/markdown";
import type { PlaybackGrant } from "@/lib/server/mux";
import type { SectionMedia } from "@/lib/server/learning";
import type { SectionNarration } from "@/lib/server/sectionAudio";
import { formatDuration, formatSize } from "@/lib/server/mux";
import { AudioBar } from "./AudioBar";
import { MediaBlock } from "./MediaBlock";
import styles from "./learn.module.css";

/**
 * Section content: optional featured media first (each with its transcript),
 * then the section narration (with its script as the transcript), then the
 * text, which is the lesson. With no media the page is just text.
 */
export function SectionBody({
  media,
  texts,
  posterUrls = {},
  narration = null,
  playbackAction,
  narrationAction,
}: {
  media: SectionMedia[];
  narration?: SectionNarration | null;
  texts: { id: string; body: string }[];
  posterUrls?: Record<string, string | null>;
  /** Course preview: playback checked against the preview roles, not an enrolment. */
  playbackAction?: (contentItemId: string) => Promise<PlaybackGrant>;
  narrationAction?: (narrationId: string) => Promise<NarrationGrant>;
}) {
  return (
    <>
      {media.map((m) => (
        <div key={m.id}>
          <MediaBlock
            contentItemId={m.id}
            kind={m.kind}
            title={m.title}
            durationLabel={formatDuration(m.durationSeconds)}
            sizeLabel={formatSize(m.sizeBytes)}
            posterUrl={posterUrls[m.id] ?? null}
            captionsLanguage={m.captionsLanguage}
            playbackAction={playbackAction}
          />
          {m.transcriptIsSectionText ? (
            <p
              className={styles.hint}
              style={{
                maxWidth: "var(--measure-reading)",
                marginTop: "var(--space-2)",
              }}
            >
              Transcript: the text on this page is the transcript for this{" "}
              {m.kind === "video" ? "video" : "audio"}.
            </p>
          ) : m.transcript ? (
            <details className={styles.transcript}>
              <summary>Transcript{m.title ? `: ${m.title}` : ""}</summary>
              <div className={styles.transcriptBody}>{m.transcript}</div>
            </details>
          ) : null}
        </div>
      ))}
      {narration ? (
        <div>
          <AudioBar
            narrationId={narration.id}
            durationLabel={formatDuration(narration.durationSeconds)}
            sizeLabel={formatSize(narration.sizeBytes)}
            durationSeconds={narration.durationSeconds}
            narrationAction={narrationAction}
          />
          <details className={styles.transcript}>
            <summary>Transcript</summary>
            <div className={styles.transcriptBody}>{narration.transcript}</div>
          </details>
        </div>
      ) : null}
      {texts.map((t) => (
        <Markdown key={t.id} source={t.body} />
      ))}
    </>
  );
}
