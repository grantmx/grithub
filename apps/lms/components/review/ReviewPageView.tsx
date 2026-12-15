import Link from "next/link";
import { withParam } from "@/lib/returnUrl";
import { ScrollTopAfterApprove } from "./ScrollTopAfterApprove";
import ui from "@/components/ui.module.css";
import styles from "./review.module.css";
import type { AccessContext } from "@/lib/access";
import { type NextReview, type ReviewPage, approvableAll } from "@/lib/server/contentReview";
import { ApproveAllBar, ReviewItemCard, type Viewer } from "./ReviewItemCard";
import { Alert } from "@/components/Alert";
import { moduleHeading, moduleName } from "@/lib/moduleLabel";
import clsx from "clsx";

const KIND_WORD = { section: "lesson", topic: "topic", brief: "brief" } as const;

/** Super admins review at both stages (design.md §14, 2026-12-05). */
const reviewsAs = (actor: AccessContext, role: "assessor" | "moderator") =>
  actor.roles.has(role) || actor.roles.has("super_admin");
const bothStages = (actor: AccessContext) => reviewsAs(actor, "assessor") && reviewsAs(actor, "moderator");

/** Which stage this person reviews at (both roles: chosen with ?as=moderator). */
export function viewerFor(actor: AccessContext, as: string | undefined): Viewer {
  const isAssessor = reviewsAs(actor, "assessor");
  const isModerator = reviewsAs(actor, "moderator");
  const stage = isAssessor && isModerator ? (as === "moderator" ? "moderator" : "assessor") : isAssessor ? "assessor" : isModerator ? "moderator" : null;
  return { userId: actor.userId, stage, isAssessor, isAdmin: actor.roles.has("sdp_admin"), superAdmin: actor.roles.has("super_admin") };
}

/** Path with ?as= kept, for people who review at both stages. */
export function withAs(path: string, actor: AccessContext, as: string | undefined) {
  return bothStages(actor) && as === "moderator" ? `${path}?as=moderator` : path;
}

export function StageSwitch({ actor, as, path }: { actor: AccessContext; as: string | undefined; path: string }) {
  if (!bothStages(actor)) return null;
  const mod = as === "moderator";
  return (
    <nav aria-label="Review as" className={ui.chips}>
      <Link prefetch={false} href={path} className={mod ? ui.chip : ui.chipActive} aria-current={mod ? undefined : "page"}>
        As assessor
      </Link>
      <Link prefetch={false} href={withParam(path, "as", "moderator")} className={mod ? ui.chipActive : ui.chip} aria-current={mod ? "page" : undefined}>
        As moderator
      </Link>
    </nav>
  );
}

// TODO(copy): wording to be supplied by GRIT Hub (design.md §13).
export function doneMessage(done: string | undefined): string | null {
  if (!done) return null;
  // Approve all moved on to another module (design.md §14, 2026-12-09).
  const moved = done.match(/^(.*):moved:(.+)$/);
  if (moved) {
    const first = doneMessage(moved[1]);
    return `${first ? `${first} ` : ""}Nothing else in ${moduleName(moved[2]!)} waits for you, so this is the next module.`;
  }
  if (done === "approved") return "Approved.";
  if (done === "sent_back") return "Sent back with your note.";
  if (done.startsWith("approved_all:")) return `Approved ${done.slice(13)} items.`;
  if (done.startsWith("approved_both:")) {
    const n = Number(done.slice(14));
    return n === 1 ? "Approved as assessor and moderator." : `Approved ${n} items as assessor and moderator.`;
  }
  if (done === "brief_saved") return "Brief saved. It still needs approval.";
  if (done.startsWith("text_saved:")) return `Saved as version ${done.slice(11)}. It needs approval again.`;
  return null;
}

export function ReviewPageView({
  page,
  actor,
  as,
  path,
  done,
  error,
  next = null,
  approvedItem,
}: {
  page: ReviewPage;
  actor: AccessContext;
  as: string | undefined;
  path: string;
  done?: string;
  error?: string;
  /** The next page waiting for this reviewer (design.md §14, 2026-12-09). */
  next?: NextReview | null;
  /** ?item= after approving one item: start at the top (design.md §14, 2026-12-09). */
  approvedItem?: string;
}) {
  const viewer = viewerFor(actor, as);
  const back = withAs(path, actor, as);
  const message = doneMessage(done);
  const waiting = viewer.stage ? page.items.filter((i) => i.status.waitingFor === viewer.stage).length : 0;
  const approvable = viewer.stage ? approvableAll(page.items, viewer.stage, viewer.userId, viewer.superAdmin) : [];
  return (
    <div className={ui.stack}>
      {/* Approving one item returns here (design.md §14, 2026-12-09). */}
      <ScrollTopAfterApprove signal={approvedItem ? `${approvedItem}:${done ?? ""}` : undefined} />
      <p id="review-top" className={clsx(ui.hint, styles.top)}>
        <Link href={withAs("/staff/content-review", actor, as)}>Content review</Link> › {moduleHeading(page.module.code, page.module.title)}
      </p>
      <h1 className={ui.h1} style={{ margin: 0 }}>
        {page.title}
      </h1>
      <p className={ui.muted} style={{ margin: 0 }}>
        {page.ref}
        {viewer.stage ? ` · reviewing as ${viewer.stage}` : " · read-only"}
        {` · ${page.items.length} item${page.items.length === 1 ? "" : "s"}, ${waiting} waiting for you`}
      </p>
      <StageSwitch actor={actor} as={as} path={path} />
      {message ? (
        <Alert role="status" tone="success">
          {message}
        </Alert>
      ) : null}
      {error ? (
        <Alert role="alert" tone="error">
          {error}
        </Alert>
      ) : null}
      {page.outcomes.length ? (
        <details>
          <summary>Learning outcomes ({page.outcomes.length})</summary>
          <ul>
            {page.outcomes.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </details>
      ) : null}
      {page.items.map((item) => (
        <ReviewItemCard key={item.id} item={item} viewer={viewer} back={back} />
      ))}
      {viewer.stage && waiting > 0 ? (
        <ApproveAllBar
          stage={viewer.stage}
          approvable={approvable}
          waiting={waiting}
          back={back}
          superAdmin={viewer.superAdmin}
          advance={{ path, moduleId: page.module.id, moduleCode: page.module.code }}
        />
      ) : null}
      {next ? (
        <p style={{ margin: 0, textAlign: "right" }}>
          <Link href={withAs(next.href, actor, as)}>
            Skip to next {KIND_WORD[next.kind]}: {next.title}
            {next.module.id === page.module.id ? "" : ` (${moduleName(next.module.code)})`} ›
          </Link>
        </p>
      ) : null}
    </div>
  );
}
