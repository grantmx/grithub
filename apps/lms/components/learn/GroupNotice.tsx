import Link from "next/link";
import { Alert } from "@/components/Alert";
import type { GroupAccess } from "@/lib/server/learning";
import { formatGroupDate } from "@/lib/intake";

/**
 * Where the learner's monthly group is (ADR-025, design.md §14 2026-12-15):
 * waiting for the start (first lesson open), open (closing date), or closed
 * (unfinished: ask to be moved; completed: certificate and results only).
 * Nothing for courses without monthly groups.
 */
export function GroupNotice({ access }: { access: GroupAccess }) {
  if (access.phase === "self_paced") return null;
  if (access.phase === "waiting") {
    return (
      <Alert tone="info" dismissible={false}>
        Your group starts on <strong>{formatGroupDate(access.startsOn)}</strong>. Until then, the first lesson is open so you
        can get a feel for the course.
      </Alert>
    );
  }
  if (access.phase === "open") {
    return access.endsOn ? (
      <p style={{ margin: 0 }}>Your group runs until {formatGroupDate(access.endsOn)}.</p>
    ) : null;
  }
  return access.completed ? (
    <Alert tone="info" dismissible={false}>
      Your group closed on {formatGroupDate(access.endsOn!)}. Your results and certificate stay here.
    </Alert>
  ) : (
    <Alert tone="error" as="div" dismissible={false}>
      <p style={{ margin: 0 }}>
        Your group closed on <strong>{formatGroupDate(access.endsOn!)}</strong>. Ask us to move you to a later group.
      </p>
      <p style={{ margin: 0 }}>
        <Link href="/messages/help/new">Ask for help</Link>
      </p>
    </Alert>
  );
}
