import Link from "next/link";
import type { Metadata } from "next";
import AutoSubmitSelect from "@/components/AutoSubmitSelect";
import ui from "@/components/ui.module.css";
import {
  PERSON_FILTERS,
  type PersonFilter,
  type PersonStatus,
  listCohorts,
  listPeople,
} from "@/lib/server/onboarding";
import { cohortsByCourse, defaultCohort } from "@/lib/cohortPicker";
import { sastToday } from "@/lib/intake";
import { requirePage } from "@/lib/server/page";
import { type ProfileStatus, profileStatuses } from "@/lib/server/qctoProfile";
import { deactivateAction, resendInviteAction } from "../actions";
import { SubmitButton } from "@/components/SubmitButton";
import { RowMenu } from "@/components/RowMenu";
import { EditPersonDialog, InviteStaffDialog } from "./StaffDialogs";
import { StaffTab } from "./StaffTab";
import { ChangeFacilitatorDialog, MoveToGroupDialog } from "./GroupDialogs";
import { groupFacilitators, listLaterGroups } from "@/lib/server/monthlyGroups";
import { Alert } from "@/components/Alert";

export const metadata: Metadata = { title: "People" };

const FILTER_LABELS: Record<PersonFilter, string> = {
  all: "All",
  invited: "Invited",
  active: "Active",
  expired: "Expired invite",
  deactivated: "Deactivated",
};

const STATUS: Record<
  PersonStatus,
  { label: string; className: string | undefined }
> = {
  active: { label: "✓ Active", className: ui.statusOk },
  invited: { label: "✉ Invited", className: "" },
  expired: { label: "! Invite expired", className: ui.statusWarn },
  deactivated: { label: "✗ Deactivated", className: ui.statusBad },
};

const PROFILE: Record<
  ProfileStatus,
  { label: string; className: string | undefined }
> = {
  not_started: { label: "– Not started", className: "" },
  in_progress: { label: "… In progress", className: ui.statusWarn },
  confirmed: { label: "✓ Confirmed", className: ui.statusOk },
};

/** Learners | Staff tabs (design.md §14, 2026-12-06). */
function PeopleTabs({ tab }: { tab: "learners" | "staff" }) {
  return (
    <nav aria-label="People">
      <ul className={ui.tabList}>
        <li>
          <Link className={ui.tab} href="/admin/people" aria-current={tab === "learners" ? "page" : undefined}>
            Learners
          </Link>
        </li>
        <li>
          <Link className={ui.tab} href="/admin/people?tab=staff" aria-current={tab === "staff" ? "page" : undefined}>
            Staff
          </Link>
        </li>
      </ul>
    </nav>
  );
}

/**
 * People (design-gate decision: one table + status filter chips; row
 * actions in a "⋯" menu; Invite / Import buttons top right). The Staff tab
 * lists the team and their roles (design.md S8).
 */
export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    cohort?: string;
    filter?: string;
    done?: string;
    error?: string;
  }>;
}) {
  const { ctx, actor } = await requirePage("/admin/people");
  const sp = await searchParams;
  const cohorts = await listCohorts(ctx);

  if (sp.tab === "staff") {
    const options = cohorts.map((c) => ({ id: c.id, name: c.name }));
    return (
      <>
        <div className={ui.spread}>
          <h1 className={ui.h1} style={{ margin: 0 }}>
            People
          </h1>
          <InviteStaffDialog cohorts={options} />
        </div>
        <PeopleTabs tab="staff" />
        <StaffTab
          ctx={ctx}
          actor={actor}
          cohorts={options}
          filter={sp.filter}
          done={sp.done}
          error={sp.error}
        />
      </>
    );
  }

  const cohort = cohorts.find((c) => c.id === sp.cohort) ?? defaultCohort(cohorts, sastToday(ctx.now()));
  const filter = (PERSON_FILTERS as readonly string[]).includes(sp.filter ?? "")
    ? (sp.filter as PersonFilter)
    : "all";

  if (!cohort) {
    return (
      <>
        <h1 className={ui.h1}>People</h1>
        <PeopleTabs tab="learners" />
        <p className={ui.muted}>
          No cohorts yet. <Link href="/admin/cohorts">Create a cohort</Link> first.
        </p>
      </>
    );
  }

  const people = await listPeople(ctx, actor, cohort.id, filter);
  // Monthly groups (ADR-025): each learner's facilitator, and later groups to move to.
  const [facilitators, laterGroups] = cohort.rolling
    ? await Promise.all([groupFacilitators(ctx, cohort.id), listLaterGroups(ctx, actor, cohort.id)])
    : [[], []];
  const facilitatorName = new Map(facilitators.map((f) => [f.userId, f.name]));
  const profiles = await profileStatuses(
    ctx,
    people.map((p) => p.userId),
  );
  const href = (f: PersonFilter) =>
    `/admin/people?cohort=${cohort.id}&filter=${f}`;

  return (
    <>
      <div className={ui.spread}>
        <h1 className={ui.h1} style={{ margin: 0 }}>
          People
        </h1>
        <div className={ui.row}>
          <Link
            className={ui.button}
            href={`/admin/people/invite?cohort=${cohort.id}`}
          >
            Invite learner
          </Link>
          <Link
            className={ui.secondary}
            href={`/admin/people/import?cohort=${cohort.id}`}
          >
            Import CSV
          </Link>
        </div>
      </div>

      <PeopleTabs tab="learners" />

      {sp.done === "resent" ? (
        <Alert role="status" tone="success">
          Invitation re-sent.
        </Alert>
      ) : null}
      {sp.done === "deactivated" ? (
        <Alert role="status" tone="success">
          Learner deactivated and signed out everywhere.
        </Alert>
      ) : null}
      {sp.error ? (
        <Alert role="alert" tone="error">
          That action couldn&apos;t be completed.
        </Alert>
      ) : null}

      <div className={ui.spread}>
        <nav aria-label="Filter by status" className={ui.chips}>
          {PERSON_FILTERS.map((f) => (
            <Link
              key={f}
              href={href(f)}
              className={f === filter ? ui.chipActive : ui.chip}
              aria-current={f === filter ? "true" : undefined}
            >
              {FILTER_LABELS[f]}
            </Link>
          ))}
        </nav>
        <form method="get" className={ui.row}>
          <input type="hidden" name="filter" value={filter} />
          <label htmlFor="cohort" className={ui.srOnly}>
            Cohort
          </label>
          <AutoSubmitSelect
            id="cohort"
            name="cohort"
            className={ui.select}
            defaultValue={cohort.id}
            style={{ width: "auto" }}
          >
            {cohortsByCourse(cohorts).map((group) => (
              <optgroup key={group.course} label={group.course}>
                {group.cohorts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </AutoSubmitSelect>
          <noscript>
            <SubmitButton type="submit" className={ui.secondary}>
              Show
            </SubmitButton>
          </noscript>
        </form>
      </div>

      <div className={ui.tableWrap}>
        <table className={ui.table}>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Email</th>
              <th scope="col">Status</th>
              <th scope="col">Passkeys</th>
              <th scope="col">QCTO profile</th>
              {cohort.rolling ? <th scope="col">Facilitator</th> : null}
              <th scope="col">
                <span className={ui.srOnly}>Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {people.length === 0 ? (
              <tr>
                <td colSpan={cohort.rolling ? 7 : 6} className={ui.muted}>
                  No learners match this filter.
                </td>
              </tr>
            ) : (
              people.map((p) => (
                <tr key={p.userId}>
                  <td>{p.name}</td>
                  <td>{p.email}</td>
                  <td className={STATUS[p.status].className}>
                    {STATUS[p.status].label}
                  </td>
                  <td>{p.passkeys}</td>
                  <td
                    className={
                      PROFILE[profiles.get(p.userId) ?? "not_started"].className
                    }
                  >
                    {PROFILE[profiles.get(p.userId) ?? "not_started"].label}
                  </td>
                  {cohort.rolling ? (
                    <td>
                      {p.enrolmentStatus === "withdrawn"
                        ? "—"
                        : p.facilitatorId
                          ? (facilitatorName.get(p.facilitatorId) ?? "Former facilitator")
                          : "Not set"}
                    </td>
                  ) : null}
                  <td>
                    {p.status === "deactivated" ? null : (
                      <RowMenu label={`Actions for ${p.name}`}>
                          <EditPersonDialog
                            person={{
                              userId: p.userId,
                              name: p.name,
                              email: p.email,
                              invited: p.status === "invited" || p.status === "expired",
                            }}
                          />
                          {p.status === "invited" || p.status === "expired" ? (
                            <form action={resendInviteAction}>
                              <input
                                type="hidden"
                                name="userId"
                                value={p.userId}
                              />
                              <input
                                type="hidden"
                                name="cohortId"
                                value={cohort.id}
                              />
                              <SubmitButton
                                type="submit"
                                className={ui.textButton}
                              >
                                Resend invitation
                              </SubmitButton>
                            </form>
                          ) : null}
                          {cohort.rolling && p.enrolmentStatus !== "withdrawn" ? (
                            <>
                              <ChangeFacilitatorDialog
                                enrolmentId={p.enrolmentId}
                                name={p.name}
                                current={p.facilitatorId}
                                facilitators={facilitators}
                              />
                              {p.enrolmentStatus === "active" ? (
                                <MoveToGroupDialog enrolmentId={p.enrolmentId} name={p.name} groups={laterGroups} />
                              ) : null}
                            </>
                          ) : null}
                          <Link
                            className={ui.textButton}
                            href={`/admin/people/${p.userId}/profile?cohort=${cohort.id}`}
                          >
                            QCTO profile
                          </Link>
                          <Link
                            className={ui.textButton}
                            href={`/admin/people/${p.userId}/recovery?cohort=${cohort.id}`}
                          >
                            Start account recovery…
                          </Link>
                          <form action={deactivateAction}>
                            <input
                              type="hidden"
                              name="userId"
                              value={p.userId}
                            />
                            <input
                              type="hidden"
                              name="cohortId"
                              value={cohort.id}
                            />
                            <SubmitButton
                              type="submit"
                              className={ui.textButton}
                            >
                              Deactivate (signs them out and blocks access)
                            </SubmitButton>
                          </form>
                      </RowMenu>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
