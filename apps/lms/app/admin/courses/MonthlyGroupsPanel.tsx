"use client";

import { useActionState, useState } from "react";
import ui from "@/components/ui.module.css";
import { Alert } from "@/components/Alert";
import { MultiSelectChips } from "@/components/MultiSelectChips";
import { SubmitButton } from "@/components/SubmitButton";
import { EditCohortDialog } from "../AdminForms";
import { saveMonthlySettingsAction } from "../monthly-actions";
import styles from "./courses.module.css";

type Panel = {
  intake: "fixed" | "monthly";
  kind: "accredited" | "short_course";
  durationDays: number | null;
  days: number;
  staff: { userId: string; name: string; role: "facilitator" | "assessor" | "moderator" }[];
  candidates: { userId: string; name: string }[];
  groups: {
    id: string;
    name: string;
    startsOn: string;
    endsOn: string;
    learners: number;
    cap: number;
    eisaOn: string | null;
    assessmentCentreId: string | null;
    moderationRatePercent: number;
    qualificationTitle: string;
  }[];
};

const fmt = new Intl.DateTimeFormat("en-ZA", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const day = (ymd: string) => fmt.format(new Date(`${ymd}T00:00:00Z`));

/**
 * Admin → Courses → Edit: "Monthly groups" (ADR-025, design.md §14
 * 2026-12-15). Paid courses start a group on the 1st Monday of each month;
 * here the admin turns that on, sets the group length and the standing staff,
 * and sees the upcoming and current groups.
 */
export function MonthlyGroupsPanel({
  qualificationId,
  paid,
  panel,
  centres,
}: {
  qualificationId: string;
  paid: boolean;
  panel: Panel;
  centres: { id: string; code: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(saveMonthlySettingsAction, {});
  const [monthly, setMonthly] = useState(panel.intake === "monthly");
  const options = panel.candidates.map((c) => ({ value: c.userId, label: c.name }));
  const of = (role: string) => panel.staff.filter((s) => s.role === role).map((s) => s.userId);
  const assessor = of("assessor")[0] ?? "";
  return (
    <section className={ui.stack} aria-labelledby="monthly-heading">
      <h2 id="monthly-heading" className={ui.h2}>
        Monthly groups
      </h2>
      <p className={ui.hint} style={{ margin: 0 }}>
        A new group starts on the 1st Monday of every month (the next working day after a public holiday). Buyers join the next
        group; each group runs for the course&apos;s duration, then closes. Each facilitator takes up to 20 learners a group.
      </p>
      <form action={action} className={ui.stack}>
        {state.error ? (
          <Alert role="alert" tone="error">
            {state.error}
          </Alert>
        ) : state.success ? (
          <Alert role="status" tone="success">
            {state.success}
          </Alert>
        ) : null}
        <input type="hidden" name="qualificationId" value={qualificationId} />
        <label className={ui.row} style={{ gap: "var(--space-2)" }}>
          <input
            type="checkbox"
            name="intake"
            value="monthly"
            checked={monthly}
            onChange={(e) => setMonthly(e.target.checked)}
            disabled={!paid && !monthly}
          />
          Start a group every month
        </label>
        {!paid ? <span className={ui.hint}>Monthly groups are for paid courses: set a price first.</span> : null}
        {/* Every control on one row; wraps when narrow
            (design.md §14, 2026-12-17). Hints stay under each control. */}
        <div className={styles.inlineRow}>
          <div className={`${ui.field} ${styles.inlineNarrow}`}>
            <label className={ui.label} htmlFor="durationDays">
              Duration (days)
            </label>
            <input
              placeholder=" "
              id="durationDays"
              name="durationDays"
              type="number"
              min={1}
              max={3650}
              step={1}
              defaultValue={panel.durationDays ?? ""}
              className={ui.input}
              aria-describedby="durationDays-hint"
              required={monthly && panel.kind === "accredited"}
            />
            <span id="durationDays-hint" className={ui.hint}>
              {panel.kind === "accredited"
                ? "Calendar days, from the Skills Programme document."
                : "Calendar days. Leave empty for 30."}
            </span>
          </div>
          <div className={styles.inlineWide}>
            <MultiSelectChips
              id="facilitatorId"
              name="facilitatorId"
              label="Facilitators"
              options={options}
              defaultValue={of("facilitator")}
              emptyText="No facilitators"
              hint="Group size is 20 learners per facilitator; learners are shared out evenly."
            />
          </div>
          <div className={`${ui.field} ${styles.inlineWide}`}>
            <label className={ui.label} htmlFor="assessorId">
              Assessor
            </label>
            <select id="assessorId" name="assessorId" className={ui.select} defaultValue={assessor}>
              <option value="">Not set</option>
              {panel.candidates.map((c) => (
                <option key={c.userId} value={c.userId}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.inlineWide}>
            <MultiSelectChips
              id="moderatorId"
              name="moderatorId"
              label="Moderators"
              options={options}
              defaultValue={of("moderator")}
              emptyText="No moderators"
              hint="Staff changes apply to groups that haven't started."
            />
          </div>
        </div>
        {options.length === 0 ? (
          <span className={ui.hint}>No staff yet: invite them in Admin → People → Staff first.</span>
        ) : null}
        <SubmitButton type="submit" className={styles.saveButton} disabled={pending}>
          {pending ? "Saving…" : "Save monthly groups"}
        </SubmitButton>
      </form>

      {panel.groups.length > 0 ? (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <caption className={ui.srOnly}>Upcoming and current groups</caption>
            <thead>
              <tr>
                <th scope="col">Group</th>
                <th scope="col">Dates</th>
                <th scope="col">Learners</th>
                <th scope="col">
                  <span className={ui.srOnly}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {panel.groups.map((g) => (
                <tr key={g.id}>
                  <td>{g.name}</td>
                  <td>
                    {day(g.startsOn)} → {day(g.endsOn)}
                  </td>
                  <td>
                    {g.learners} / {g.cap}
                  </td>
                  <td>
                    <EditCohortDialog
                      cohort={{ ...g, openEnrolment: false }}
                      centres={centres}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : monthly ? (
        <p className={ui.muted}>Groups appear here once you save.</p>
      ) : null}
    </section>
  );
}
