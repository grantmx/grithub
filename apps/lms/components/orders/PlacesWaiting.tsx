import { claimPlaceAction } from "@/app/(learn)/order-actions";
import { Alert } from "@/components/Alert";
import learn from "@/components/learn/learn.module.css";
import page from "@/components/page.module.css";
import { SubmitButton } from "@/components/SubmitButton";
import type { ClaimProblem, WaitingPlace } from "@/lib/server/claims";
import styles from "./orders.module.css";

/** ?claim=<code> after Claim my place didn't go through. Only known codes are shown. */
const PROBLEMS: Record<ClaimProblem, string> = {
  gone: "That place has been given to someone else.",
  claimed: "That place has already been claimed.",
  expired: "That place's link has expired. Ask the person who bought it to send it again.",
  withdrawn: "That place is no longer available.",
  email: "That place is for a different email address.",
  other: "That place couldn't be claimed. Try again.",
};

export const claimProblem = (code: unknown): string | null =>
  typeof code === "string" && Object.hasOwn(PROBLEMS, code) ? PROBLEMS[code as ClaimProblem] : null;

/**
 * "Thandi Mokoena bought you a place on Customer Service Basics" with Claim
 * my place (design.md §14, 2026-12-13, phase 3): on Home and Learn, for every
 * place bought for this account's email, so a lost email doesn't matter.
 */
export function PlacesWaiting({ places, from, problem }: { places: WaitingPlace[]; from: "/" | "/learn"; problem: string | null }) {
  if (places.length === 0 && !problem) return null;
  return (
    <section className={page.panel} aria-labelledby="places-waiting">
      <h2 id="places-waiting" className={page.panelTitle}>
        {places.length === 1 ? "A place is waiting for you" : places.length ? "Places waiting for you" : "Your place"}
      </h2>
      {problem ? (
        <Alert role="alert" tone="error">
          {problem}
        </Alert>
      ) : null}
      {places.map((p) => (
        <form key={p.recipientId} action={claimPlaceAction} className={styles.waiting}>
          <input type="hidden" name="recipientId" value={p.recipientId} />
          <input type="hidden" name="from" value={from} />
          <p>
            {p.buyerName} bought you a place on <strong>{p.what}</strong>.
          </p>
          <SubmitButton type="submit" className={learn.button}>
            Claim my place
          </SubmitButton>
        </form>
      ))}
    </section>
  );
}
