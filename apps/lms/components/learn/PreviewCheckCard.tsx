import type { PreviewCheckView } from "@/lib/server/preview";
import { SubmitButton } from "@/components/SubmitButton";
import { Icon } from "../Icon";
import styles from "./learn.module.css";
import { PreviewCheckForm } from "./PreviewCheckForm";
import { FocusOnChange } from "./SectionForms";
import clsx from "clsx";

/**
 * The section check in course preview (design.md §14, 2026-12-06): the
 * learner's check card, plus "Next question in pool" to work through every
 * question, starting at question 1. Its buttons update the card in place
 * (PreviewCheckForm, 2026-12-15: no page reload, Fundisa keeps talking);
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
  const triesLeft = view.maxAttempts - view.tryNo;
  const next = view.position < view.total ? view.position + 1 : null;

  return (
    <section id="check" className={styles.check} aria-labelledby="check-title">
      <div className={styles.checkHeader}>
        <h2 id="check-title" tabIndex={-1} className={styles.checkTitle}>
          Check your understanding
        </h2>
        <span className={styles.hint}>
          Question {view.tryNo} of up to {view.maxAttempts}
        </span>
      </div>
      <p className={styles.hint}>
        Pool question {view.position} of {view.total}
      </p>
      <FocusOnChange
        watch={`${view.position}:${view.tryNo}:${view.state}`}
        targetId="check-title"
      />

      {view.state === "question" ? (
        <>
          {view.invalid ? (
            <p role="alert" className={styles.alert}>
              That didn&apos;t work. Please try again.
            </p>
          ) : null}
          <PreviewCheckForm
            key={view.nonce}
            sectionId={sectionId}
            fields={{ q: view.position, t: view.tryNo, n: view.nonce }}
            className={styles.stack}
          >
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
          </PreviewCheckForm>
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
            <PreviewCheckForm
              sectionId={sectionId}
              fields={{ q: view.position, t: view.tryNo + 1 }}
            >
              <SubmitButton type="submit" className={styles.secondary}>
                Try again ({triesLeft} left)
              </SubmitButton>
            </PreviewCheckForm>
          ) : null}
        </div>
      )}

      <PreviewCheckForm sectionId={sectionId} fields={{ q: next ?? 1 }}>
        <SubmitButton type="submit" className={styles.secondary}>
          {next ? `Next question in pool (${next} of ${view.total})` : "Back to pool question 1"}
          {next ? (
            <>
              {" "}
              <Icon name="next" />
            </>
          ) : null}
        </SubmitButton>
      </PreviewCheckForm>
    </section>
  );
}
