import Link from "next/link";
import { approveAllAction, approveBothAction, resolveFlagAction, reviewAction } from "@/app/staff/content-review/actions";
import { Icon } from "@/components/Icon";
import learn from "@/components/learn/learn.module.css";
import ui from "@/components/ui.module.css";
import { Markdown } from "@/lib/markdown";
import type { ApprovalStage } from "@/lib/server/contentApproval";
import type { QuestionContent, ReviewItem, SignOff } from "@/lib/server/contentReview";
import { DiffField, DiffLegend } from "./DiffText";
import styles from "./review.module.css";
import { SubmitButton } from "@/components/SubmitButton";
import { withParam } from "@/lib/returnUrl";
import clsx from "clsx";

const dateFmt = new Intl.DateTimeFormat("en-ZA", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Johannesburg" });

export type Viewer = {
  userId: string;
  /** The stage this person reviews at on this page; null = read-only (SDP admin). */
  stage: ApprovalStage | null;
  isAssessor: boolean;
  isAdmin: boolean;
  /** Super admin: may approve both stages (design.md §14, 2026-12-05). */
  superAdmin: boolean;
};

function itemLabel(item: ReviewItem): string {
  const c = item.content;
  if (c.kind === "text") return "Lesson text";
  if (c.kind === "media") return `${c.itemKind[0]!.toUpperCase()}${c.itemKind.slice(1)}: ${c.title}`;
  if (c.kind === "question") return `Question ${c.ref ?? ""}`.trim();
  return "Practical brief";
}

export function StatusBadge({ item }: { item: ReviewItem }) {
  const s = item.status;
  if (s.waitingFor === null)
    return (
      <span className={styles.badgeOk}>
        <Icon name="correct" size={14} /> Approved
      </span>
    );
  if (s.sentBack) return <span className={styles.badgeBack}>Sent back by the {s.waitingFor}</span>;
  return <span className={styles.badgeWait}>Waiting for the {s.waitingFor}</span>;
}

function SignOffLine({ who, s }: { who: string; s: SignOff }) {
  if (s.legacy) return <p style={{ margin: 0 }}>Approved before the review workflow existed (recorded as legacy).</p>;
  const verb = s.outcome === "approved" ? "Approved" : "Sent back";
  return (
    <p style={{ margin: 0 }}>
      <strong>
        {verb} by {s.reviewerName ?? "a former staff member"}
      </strong>{" "}
      ({who}) on {dateFmt.format(s.at)}
      {s.note ? <>: {s.note}</> : "."}
    </p>
  );
}

function QuestionAsLearner({ q }: { q: QuestionContent }) {
  return (
    <div className={styles.preview}>
      <p className={styles.previewLabel}>As the learner sees it, with the answer key</p>
      <div className={learn.fieldset} role="group" aria-label="Question">
        <p className={learn.stem}>{q.stem}</p>
        {q.options.map((o, i) => (
          <div key={i} className={clsx(learn.optionResult, o.correct && learn.optionCorrect)}>
            <span aria-hidden="true">{o.correct ? <Icon name="correct" /> : null}</span>
            <span>{o.label}</span>
            {o.correct || o.pinned !== null ? (
              <span className={learn.resultTag}>
                {[o.correct ? "Correct answer" : null, o.pinned !== null ? (o.pinned === 0 ? "Always first" : "Always last") : null].filter(Boolean).join(" · ")}
              </span>
            ) : null}
          </div>
        ))}
      </div>
      {q.options.length ? <p className={ui.hint}>Learners see the answers in a shuffled order (except any marked always first or last).</p> : null}
      {q.criteria.length ? (
        <ul>
          {q.criteria.map((c, i) => (
            <li key={i}>
              Rubric: {c.label} ({c.maxMarks} marks){c.guidance ? <div className={ui.hint}>{c.guidance}</div> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {q.explanation ? (
        <p style={{ marginBottom: 0 }}>
          <strong>Explanation:</strong> {q.explanation}
        </p>
      ) : (
        <p className={ui.hint}>No explanation.</p>
      )}
    </div>
  );
}

const optionsText = (q: QuestionContent) =>
  q.options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o.label}${o.correct ? "  [correct answer]" : ""}${o.pinned !== null ? "  [pinned]" : ""}`).join("\n");

function Changes({ item }: { item: ReviewItem }) {
  const c = item.content;
  if (c.kind === "text" && c.previous) {
    return (
      <details className={styles.box} open>
        <summary className={styles.boxTitle}>Changes since version {c.previous.version}</summary>
        <DiffLegend />
        <DiffField label="Title" before={c.previous.title} after={c.title} />
        <DiffField label="Text (Markdown)" before={c.previous.body} after={c.body} />
      </details>
    );
  }
  if (c.kind === "question" && c.previous) {
    const p = c.previous;
    return (
      <details className={styles.box} open>
        <summary className={styles.boxTitle}>Changes since version {p.version}</summary>
        <DiffLegend />
        <DiffField label="Question" before={p.stem} after={c.stem} />
        <DiffField label="Answers" before={optionsText(p)} after={optionsText(c)} />
        <DiffField label="Explanation" before={p.explanation ?? ""} after={c.explanation ?? ""} />
      </details>
    );
  }
  return null;
}

function Content({ item }: { item: ReviewItem }) {
  const c = item.content;
  if (c.kind === "text")
    return (
      <div className={styles.preview}>
        <p className={styles.previewLabel}>As the learner sees it</p>
        <h3 style={{ marginTop: 0 }}>{c.title}</h3>
        <Markdown source={c.body} />
      </div>
    );
  if (c.kind === "media") return <p className={ui.muted}>Review this {c.itemKind} on the lesson page.</p>;
  if (c.kind === "question")
    return (
      <>
        <p className={styles.meta}>
          <span>Curriculum: {c.componentRef}</span>
          {c.difficulty ? <span>Difficulty: {c.difficulty}</span> : null}
          {c.cognitiveLevel ? <span>Cognitive level: {c.cognitiveLevel}</span> : null}
          {c.served ? <span>Already served to learners</span> : null}
        </p>
        <QuestionAsLearner q={c} />
      </>
    );
  return (
    <>
      <div className={styles.preview}>
        <p className={styles.previewLabel}>As the learner sees it</p>
        <h3 style={{ marginTop: 0 }}>{c.title}</h3>
        <Markdown source={c.instructions} />
        {c.variants.map((v) => (
          <section key={v.label}>
            <h4>Variant {v.label}</h4>
            <Markdown source={v.instructions} />
          </section>
        ))}
      </div>
      <div className={ui.tableWrap}>
        <table className={ui.table}>
          <caption className={ui.srOnly}>Criteria (Met / Not yet met)</caption>
          <thead>
            <tr>
              <th scope="col">Criterion</th>
              <th scope="col">What to look for</th>
            </tr>
          </thead>
          <tbody>
            {c.criteria.map((k) => (
              <tr key={k.code}>
                <td>
                  <strong>{k.code}</strong> {k.label}
                </td>
                <td style={{ whiteSpace: "pre-wrap" }}>{k.guidance ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={ui.hint}>The assessor records Met or Not yet met for each criterion. Competent means every criterion is Met.</p>
      {c.markingGuide ? (
        <details className={styles.box}>
          <summary className={styles.boxTitle}>Marking guide (staff only)</summary>
          <Markdown source={c.markingGuide} />
        </details>
      ) : null}
    </>
  );
}

/** One item on a review page. */
export function ReviewItemCard({ item, viewer, back }: { item: ReviewItem; viewer: Viewer; back: string }) {
  const s = item.status;
  const anchor = `item-${item.id}`;
  const here = `${back}#${anchor}`;
  // Approving goes back to the top of the page (the confirmation is there and
  // the next item is read from the top; design.md §14, 2026-12-09). The item id
  // keeps each return URL different, so the page always reloads.
  // A server action redirect keeps the scroll position, so the #review-top
  // anchor (ReviewPageView) is what brings the page back to the top.
  const top = `${withParam(back, "item", item.id)}#review-top`;
  const openFlags = item.flags.filter((f) => f.status === "open");
  const myStage = viewer.stage !== null && s.waitingFor === viewer.stage;
  const ownAssessorApproval =
    !viewer.superAdmin && viewer.stage === "moderator" && s.assessor?.outcome === "approved" && s.assessor.reviewerId === viewer.userId;
  const c = item.content;
  const editHref =
    viewer.isAssessor && c.kind === "text"
      ? `/staff/content-review/text/${item.id}?back=${encodeURIComponent(back)}`
      : viewer.isAssessor && c.kind === "question"
        ? `/staff/questions/${c.questionId}?back=${encodeURIComponent(back)}`
        : (viewer.isAssessor || viewer.isAdmin) && c.kind === "brief" && !c.published && s.assessor?.outcome !== "approved"
          ? `/staff/content-review/brief/${item.id}/edit?back=${encodeURIComponent(back)}`
          : null;

  return (
    <article id={anchor} className={styles.item} aria-labelledby={`${anchor}-title`}>
      <header className={styles.itemHead}>
        <h2 id={`${anchor}-title`} className={styles.itemTitle}>
          {itemLabel(item)}
        </h2>
        <span className={ui.hint}>version {item.version}</span>
        <StatusBadge item={item} />
        {item.editedInLms ? <span className={styles.badge}>Edited in the LMS</span> : null}
      </header>

      {s.assessor || s.moderator ? (
        <div className={s.sentBack ? styles.boxWarn : styles.box}>
          {s.assessor ? <SignOffLine who="assessor" s={s.assessor} /> : null}
          {s.moderator ? <SignOffLine who="moderator" s={s.moderator} /> : null}
          {s.sentBack && viewer.isAssessor ? (
            <p className={ui.hint} style={{ margin: 0 }}>
              {s.waitingFor === "assessor"
                ? "Edit it to make a new version, or approve this version if it is fine as it is."
                : "Edit it to make a new version: that version goes to you and then the moderator again."}
            </p>
          ) : null}
        </div>
      ) : null}

      {item.flags.length ? (
        <div className={openFlags.length ? styles.boxWarn : styles.box}>
          <p className={styles.boxTitle}>
            Reviewer notes from the package{openFlags.length ? `: ${openFlags.length} to check` : ": all checked"}
          </p>
          <ul className={styles.flagList}>
            {item.flags.map((f) => (
              <li key={f.id} className={styles.flag}>
                <p className={clsx(styles.flagText, f.status === "resolved" && styles.flagDone)}>
                  {f.status === "resolved" ? (
                    <>
                      <Icon name="correct" size={16} /> <span className={ui.srOnly}>Checked: </span>
                    </>
                  ) : null}
                  {f.note}
                  {f.sourceRef ? <span className={ui.hint}> ({f.sourceRef})</span> : null}
                </p>
                {f.status === "open" && viewer.stage ? (
                  <form action={resolveFlagAction}>
                    <input type="hidden" name="flagId" value={f.id} />
                    <input type="hidden" name="back" value={here} />
                    <SubmitButton type="submit" className={ui.secondary}>
                      Checked
                    </SubmitButton>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Changes item={item} />
      <Content item={item} />

      {myStage || editHref ? (
        <div className={styles.actions}>
          {myStage && !ownAssessorApproval ? (
            <>
              <form action={reviewAction}>
                <input type="hidden" name="type" value={item.type} />
                <input type="hidden" name="targetId" value={item.id} />
                <input type="hidden" name="stage" value={viewer.stage!} />
                <input type="hidden" name="outcome" value="approved" />
                <input type="hidden" name="back" value={top} />
                <SubmitButton type="submit" className={ui.button} disabled={openFlags.length > 0} aria-describedby={openFlags.length ? `${anchor}-blocked` : undefined}>
                  Approve
                </SubmitButton>
              </form>
              {viewer.superAdmin && viewer.stage === "assessor" ? (
                <form action={approveBothAction}>
                  <input type="hidden" name="item" value={`${item.type}:${item.id}`} />
                  <input type="hidden" name="back" value={top} />
                  <SubmitButton type="submit" className={ui.secondary} disabled={openFlags.length > 0} aria-describedby={openFlags.length ? `${anchor}-blocked` : undefined}>
                    Approve as assessor and moderator
                  </SubmitButton>
                </form>
              ) : null}
              <details className={styles.sendBack}>
                <summary className={ui.textButton}>Send back…</summary>
                <form action={reviewAction} className={ui.stack}>
                  <input type="hidden" name="type" value={item.type} />
                  <input type="hidden" name="targetId" value={item.id} />
                  <input type="hidden" name="stage" value={viewer.stage!} />
                  <input type="hidden" name="outcome" value="changes_requested" />
                  <input type="hidden" name="back" value={here} />
                  <div className={ui.field}>
                    <label htmlFor={`${anchor}-note`} className={ui.label}>
                      What needs to change?
                    </label>
                    <textarea id={`${anchor}-note`} name="note" className={ui.input} rows={3} maxLength={2000} required placeholder=" " />
                  </div>
                  <SubmitButton type="submit" className={ui.secondary}>
                    Send back
                  </SubmitButton>
                </form>
              </details>
            </>
          ) : null}
          {myStage && ownAssessorApproval ? (
            <p className={ui.hint}>You approved this as the assessor, so a different moderator must approve it.</p>
          ) : null}
          {editHref ? (
            <Link href={editHref} className={ui.secondary}>
              <Icon name="edit" size={16} /> Edit
            </Link>
          ) : null}
        </div>
      ) : null}
      {myStage && openFlags.length ? (
        <p id={`${anchor}-blocked`} className={ui.hint} style={{ margin: 0 }}>
          Tick every reviewer note as checked before approving.
        </p>
      ) : null}
    </article>
  );
}

/** "Approve all" bar at the end of the page, after every item has been shown in full. */
export function ApproveAllBar({
  stage,
  approvable,
  waiting,
  back,
  superAdmin = false,
  advance,
}: {
  stage: ApprovalStage;
  approvable: ReviewItem[];
  waiting: number;
  back: string;
  superAdmin?: boolean;
  /** This page's path: after approving, go on to the next page waiting (design.md §14, 2026-12-09). */
  advance?: { path: string; moduleId: string; moduleCode: string };
}) {
  const left = waiting - approvable.length;
  return (
    <div className={styles.approveAll}>
      <p style={{ margin: 0 }}>
        {approvable.length
          ? `${approvable.length} item${approvable.length === 1 ? "" : "s"} on this page can be approved together.`
          : "Nothing on this page can be approved together."}
        {left > 0 ? <span className={ui.hint}> {left} more need a decision on their own (sent back, unchecked notes, or approved by you as the assessor).</span> : null}
      </p>
      {approvable.length ? (
        <form action={approveAllAction}>
          <input type="hidden" name="stage" value={stage} />
          <input type="hidden" name="back" value={back} />
          {advance ? (
            <>
              <input type="hidden" name="advance" value={advance.path} />
              <input type="hidden" name="moduleId" value={advance.moduleId} />
              <input type="hidden" name="moduleCode" value={advance.moduleCode} />
            </>
          ) : null}
          {approvable.map((i) => (
            <input key={i.id} type="hidden" name="item" value={`${i.type}:${i.id}`} />
          ))}
          <SubmitButton type="submit" className={ui.button}>
            Approve all {approvable.length}
          </SubmitButton>
        </form>
      ) : null}
      {approvable.length && superAdmin && stage === "assessor" ? (
        <form action={approveBothAction}>
          <input type="hidden" name="back" value={back} />
          {advance ? (
            <>
              <input type="hidden" name="advance" value={advance.path} />
              <input type="hidden" name="moduleId" value={advance.moduleId} />
              <input type="hidden" name="moduleCode" value={advance.moduleCode} />
            </>
          ) : null}
          {approvable.map((i) => (
            <input key={i.id} type="hidden" name="item" value={`${i.type}:${i.id}`} />
          ))}
          <SubmitButton type="submit" className={ui.secondary}>
            Approve all {approvable.length} as assessor and moderator
          </SubmitButton>
        </form>
      ) : null}
    </div>
  );
}
