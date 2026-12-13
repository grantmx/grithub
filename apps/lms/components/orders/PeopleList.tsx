import type { ReactNode } from "react";
import ui from "@/components/ui.module.css";
import type { PersonPlace, PersonView, PlaceStatus } from "@/lib/server/orders";
import { orderDate } from "./format";
import styles from "./orders.module.css";

export const PLACE_STATUS_LABEL: Record<PlaceStatus, string> = {
  waiting: "Waiting to be claimed",
  expired: "Link expired",
  claimed: "Claimed",
  returned: "Already had it",
  withdrawn: "Withdrawn",
};

function linkNote(p: PersonView, now: Date): string | null {
  if (p.claimedAt) return `Claimed ${orderDate(p.claimedAt)}`;
  if (!p.places.some((pl) => pl.status === "waiting" || pl.status === "expired")) return null;
  if (!p.linkExpiresAt) return "Email not sent yet: we'll keep trying";
  return p.linkExpiresAt > now ? `Link works until ${orderDate(p.linkExpiresAt)}` : `Link expired ${orderDate(p.linkExpiresAt)}`;
}

/**
 * The people a buyer bought for and the state of each place (design.md §14,
 * 2026-12-13, phase 3). The buyer's order page adds Resend / Give to someone
 * else; the admin order page adds Move on claimed places.
 */
export function PeopleList({
  people,
  now,
  actions,
  placeAction,
  showReason = false,
}: {
  people: PersonView[];
  now: Date;
  actions?: (p: PersonView) => ReactNode;
  placeAction?: (place: PersonPlace, p: PersonView) => ReactNode;
  showReason?: boolean;
}) {
  return (
    <ul className={ui.stack}>
      {people.map((p) => {
        const note = linkNote(p, now);
        return (
          <li key={p.recipientId}>
            <div className={styles.personHead}>
              <div>
                <p className={styles.personName}>{p.name}</p>
                <p className={ui.muted}>
                  {p.email}
                  {note ? ` · ${note}` : ""}
                </p>
                {showReason && p.moveReason ? <p className={ui.muted}>Moved to them: {p.moveReason}</p> : null}
              </div>
            </div>
            <ul className={styles.places}>
              {p.places.map((pl) => (
                <li key={pl.seatId}>
                  <span>{pl.title}</span>
                  <span>
                    {PLACE_STATUS_LABEL[pl.status]}
                    {placeAction ? <> {placeAction(pl, p)}</> : null}
                  </span>
                </li>
              ))}
            </ul>
            {actions ? actions(p) : null}
          </li>
        );
      })}
    </ul>
  );
}
