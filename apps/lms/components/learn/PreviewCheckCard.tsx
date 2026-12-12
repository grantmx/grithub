import type { PreviewCheckView } from "@/lib/server/preview";
import { SubmitButton } from "@/components/SubmitButton";
import { Icon } from "../Icon";
import styles from "./learn.module.css";
import clsx from "clsx";

/**
 * The section check in course preview (design.md §14, 2026-12-06): the
 * learner's check card, plus "Next question in pool" to work through every
 * question, starting at question 1. Plain GET forms back to the same page:
 * nothing is saved, and it works without JavaScript. The card can be ignored;
 * "Go to next item" never waits for it.
 */
export function PreviewCheckCard({
  sectionId,
  view,
}: {
  sectionId: string;
  view: PreviewCheckView;
}) {
  if (view.state === "none") return null;
  const action = `/preview/section/${sectionId}#check`;
  const triesLeft = view.maxAttempts - view.tryNo;
  const next = view.position < view.total ? view.position + 1 : null;

  return (
    <section id="check" className={styles.check} aria-labelledby="check-title">
      <div className={styles.checkHeader}>
        <h2 id="check-title" className={styles.checkTitle}>
          Check your understanding
        </h2>
        <span className={styles.hint}>
          Question {view.tryNo} of up to {view.maxAttempts}
        </span>
      </div>
      <p className={styles.hint}>
        Pool question {view.position} of {view.total}
      </p>

      {view.state === "question" ? (
        <>
          {view.invalid ? (
            <p role="alert" className={styles.alert}>
              That didn&apos;t work. Please try again.
            </p>
          ) : null}
          <form action={action} method="get" className={styles.stack}>
            <input type="hidden" name="q" value={view.position} />
            <input type="hidden" name="t" value={view.tryNo} />
            <input type="hidden" name="n" value={view.nonce} />
            <fieldset className={styles.fieldset}>
              <legend className={styles.stem}>{view.stem}</legend>
              {view.options.map((o) => (
                <label key={o.token} className={styles.option}>
                  <input type="radio" name="a" value={o.token} required />
                  <span>{o.label}</span>
                </label>
              ))}
            </fieldset>
            <SubmitButton type="submit" className={styles.button}>
              Check answer
            </SubmitButton>
          </form>
        </>
      ) : (
        <div className={styles.stack} aria-live="polite">
          <p className={view.correct ? styles.verdictOk : styles.verdictBad}>
            <Icon name={view.correct ? "correct" : "wrong"} size={24} />
            {view.correct ? "Correct" : "Not quite"}
          </p>
          <fieldset className={styles.fieldset}>
            <legend className={styles.stem}>{view.stem}</legend>
            {view.options.map((o) => {
              const isCorrect = o.token === view.correctToken;
              const isChosen = o.token === view.chosenToken;
              return (
                <div
                  key={o.token}
                  className={clsx(styles.optionResult, isCorrect && styles.optionCorrect, !isCorrect && isChosen && styles.optionWrong)}
                >
                  <span aria-hidden="true">
                    {isCorrect ? <Icon name="correct" /> : isChosen ? <Icon name="wrong" /> : null}
                  </span>
                  <span>{o.label}</span>
                  {isCorrect || isChosen ? (
                    <span className={styles.resultTag}>
                      {isCorrect && isChosen ? "Your answer · correct" : isCorrect ? "Correct answer" : "Your answer"}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </fieldset>
          {view.explanation ? <p>{view.explanation}</p> : null}
          {view.canRetry ? (
            <form action={action} method="get">
              <input type="hidden" name="q" value={view.position} />
              <input type="hidden" name="t" value={view.tryNo + 1} />
              <SubmitButton type="submit" className={styles.secondary}>
                Try again ({triesLeft} left)
              </SubmitButton>
            </form>
          ) : null}
        </div>
      )}

      <form action={action} method="get">
        <input type="hidden" name="q" value={next ?? 1} />
        <SubmitButton type="submit" className={styles.secondary}>
          {next ? `Next question in pool (${next} of ${view.total})` : "Back to pool question 1"}
          {next ? (
            <>
              {" "}
              <Icon name="next" />
            </>
          ) : null}
        </SubmitButton>
      </form>
    </section>
  );
}
