import Link from "next/link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { SubmitButton } from "@/components/SubmitButton";
import { Icon } from "@/components/Icon";
import { PreviewChip } from "@/components/learn/PreviewChip";
import styles from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { PageHero } from "@/components/PageHero";
import { isUuid } from "@/lib/server/input";
import { requirePage } from "@/lib/server/page";
import {
  PreviewError,
  gradePreviewPaper,
  isPaperSeed,
  newPaperSeed,
  previewPaper,
} from "@/lib/server/preview";
import clsx from "clsx";

export const metadata: Metadata = { title: "Preview final exam" };
export const dynamic = "force-dynamic";

type Search = Record<string, string | string[] | undefined>;

/** Answers from the GET form: a1=token, a2=token&a2=token (multi-answer). */
function answersFrom(sp: Search): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const [key, value] of Object.entries(sp)) {
    const m = /^a(\d{1,3})$/.exec(key);
    if (!m || value === undefined) continue;
    const list = (Array.isArray(value) ? value : [value])
      .filter((v) => v.length <= 64)
      .slice(0, 20);
    out.set(Number(m[1]), list);
  }
  return out;
}

/**
 * Course preview, a short course's final exam (design.md §14, 2026-12-06):
 * a freshly drawn paper on one page (no time limit, nothing saved), then the
 * score, pass or not against the pass mark, and every question with the
 * correct answer. "Draw another paper" starts again with a new draw.
 */
export default async function PreviewExamPage({
  params,
  searchParams,
}: {
  params: Promise<{ qualificationId: string }>;
  searchParams: Promise<Search>;
}) {
  const { qualificationId } = await params;
  const sp = await searchParams;
  const path = `/preview/${qualificationId}/exam`;
  const { ctx, actor } = await requirePage(path);
  if (!isUuid(qualificationId)) notFound();
  const seed = typeof sp.s === "string" ? sp.s : undefined;
  if (!isPaperSeed(seed)) redirect(`${path}?s=${newPaperSeed()}`);

  const crumb = (
    <>
      <Link href={`/preview/${qualificationId}`} className={styles.textLink}>
        Course
      </Link>{" "}
      › Final exam
    </>
  );
  const again = (
    <Link href={path} className={styles.secondary}>
      Draw another paper
    </Link>
  );

  let r: Awaited<ReturnType<typeof gradePreviewPaper>> = null;
  let paper: Awaited<ReturnType<typeof previewPaper>> | null = null;
  try {
    if (sp.submitted === "1")
      r = await gradePreviewPaper(
        ctx,
        actor,
        qualificationId,
        seed,
        answersFrom(sp),
      );
    else paper = await previewPaper(ctx, actor, qualificationId, seed);
  } catch (e) {
    if (e instanceof PreviewError) notFound();
    throw e;
  }

  if (sp.submitted === "1") {
    if (!r) notFound();
    return (
      <div className={page.page}>
        <PageHero
          art="programme"
          crumb={crumb}
          title={
            <>
              {r.exam.title}
              <PreviewChip />
            </>
          }
          actions={again}
        />
        <section className={page.panel} aria-labelledby="score-title">
          <h2 id="score-title" className={page.panelTitle}>
            Your score
          </h2>
          <p className={styles.score}>
            {r.raw} / {r.max}
          </p>
          <p className={styles.muted}>
            {r.percent}% · pass mark {r.exam.passMarkPercent}%.
          </p>
          <p>
            <strong>{r.passed ? "Passed." : "Not passed."}</strong> In preview
            no certificate is issued and nothing is saved.
          </p>
        </section>
        <section className={page.panel} aria-labelledby="answers-title">
          <h2 id="answers-title" className={page.panelTitle}>
            Your answers
          </h2>
          <ol className={styles.list}>
            {r.items.map((it) => (
              <li key={it.position} className={styles.check}>
                <p
                  className={
                    it.isCorrect ? styles.verdictOk : styles.verdictBad
                  }
                >
                  <Icon name={it.isCorrect ? "correct" : "wrong"} />
                  Question {it.position}:{" "}
                  {it.isCorrect ? "Correct" : "Not quite"}
                </p>
                <p className={styles.stem}>{it.stem}</p>
                <div className={styles.fieldset}>
                  {it.options.map((o, i) => (
                    <div
                      key={i}
                      className={clsx(styles.optionResult, o.correct && styles.optionCorrect, !o.correct && o.chosen && styles.optionWrong)}
                    >
                      <span aria-hidden="true">
                        {o.correct ? (
                          <Icon name="correct" />
                        ) : o.chosen ? (
                          <Icon name="wrong" />
                        ) : null}
                      </span>
                      <span>{o.label}</span>
                      {o.correct || o.chosen ? (
                        <span className={styles.resultTag}>
                          {o.correct && o.chosen
                            ? "Your answer · correct"
                            : o.correct
                              ? "Correct answer"
                              : "Your answer"}
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
                {it.explanation ? <p>{it.explanation}</p> : null}
              </li>
            ))}
          </ol>
          <p>{again}</p>
        </section>
      </div>
    );
  }

  if (!paper || paper.state === "none") notFound();
  if (paper.state === "not_ready") {
    return (
      <div className={page.page}>
        <PageHero
          art="programme"
          crumb={crumb}
          title={
            <>
              {paper.exam.title}
              <PreviewChip />
            </>
          }
        />
        <section className={page.panel} aria-label="Not ready">
          <p role="status">
            This exam can&apos;t be drawn yet: a question bank has fewer active
            questions than the exam needs. Learners would see &ldquo;This
            assessment isn&apos;t ready yet.&rdquo;
          </p>
        </section>
      </div>
    );
  }
  return (
    <div className={page.page}>
      <PageHero
        art="programme"
        crumb={crumb}
        title={
          <>
            {paper.exam.title}
            <PreviewChip />
          </>
        }
        byline={`${paper.items.length} questions · pass mark ${paper.exam.passMarkPercent}% · no time limit in preview`}
        actions={again}
      />
      <form action={path} method="get" className={page.panel}>
        <input type="hidden" name="s" value={seed} />
        <input type="hidden" name="submitted" value="1" />
        <ol className={styles.list}>
          {paper.items.map((it) => (
            <li key={it.position} className={styles.check}>
              <fieldset className={styles.fieldset}>
                <legend className={styles.stem}>
                  Question {it.position} of {paper.items.length}: {it.stem}
                </legend>
                {it.type === "multi" ? (
                  <p className={styles.hint}>Choose all that apply.</p>
                ) : null}
                {it.options.map((o) => (
                  <label key={o.token} className={styles.option}>
                    <input
                      type={it.type === "multi" ? "checkbox" : "radio"}
                      name={`a${it.position}`}
                      value={o.token}
                    />
                    <span>{o.label}</span>
                  </label>
                ))}
              </fieldset>
            </li>
          ))}
        </ol>
        <SubmitButton type="submit" className={styles.button}>
          Submit
        </SubmitButton>
      </form>
    </div>
  );
}
