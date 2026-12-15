import type { CheckView } from "@/lib/server/sectionCheck";
import { Icon } from "../Icon";
import styles from "./learn.module.css";
import { AnswerForm, FocusOnChange, RetryForm } from "./SectionForms";
import clsx from "clsx";

/**
 * Section check (design.md "Check card states"). The browser only ever
 * receives option tokens and labels for an unanswered question; correctness
 * and the explanation are rendered here, on the server, after submitting.
 * Check answer and Try again update the card in place without reloading the
 * page (SectionForms, 2026-12-15).
 */
export function CheckCard({
  sectionId,
  view,
}: {
  sectionId: string;
  view: CheckView;
}) {
  if (view.state === "none") return null;
  const triesLeft = view.maxAttempts - view.attemptNo;

  return (
    <section id="check" className={styles.check} aria-labelledby="check-title">
      <div className={styles.checkHeader}>
        <h2 id="check-title" tabIndex={-1} className={styles.checkTitle}>
          Check your understanding
        </h2>
        <span className={styles.hint}>
          Question {view.attemptNo} of up to {view.maxAttempts}
        </span>
      </div>
      <FocusOnChange
        watch={`${view.attemptId}:${view.state}`}
        targetId="check-title"
      />

      {view.state === "question" ? (
        <AnswerForm
          key={view.attemptId}
          sectionId={sectionId}
          attemptId={view.attemptId}
          stem={view.stem}
          options={view.options}
        />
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
                    {isCorrect ? (
                      <Icon name="correct" />
                    ) : isChosen ? (
                      <Icon name="wrong" />
                    ) : null}
                  </span>
                  <span>{o.label}</span>
                  {isCorrect || isChosen ? (
                    <span className={styles.resultTag}>
                      {isCorrect && isChosen
                        ? "Your answer · correct"
                        : isCorrect
                          ? "Correct answer"
                          : "Your answer"}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </fieldset>
          {view.explanation ? <p>{view.explanation}</p> : null}
          {view.canRetry ? (
            <RetryForm sectionId={sectionId} triesLeft={triesLeft} />
          ) : null}
        </div>
      )}
    </section>
  );
}
