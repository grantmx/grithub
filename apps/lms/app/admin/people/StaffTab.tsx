import Link from "next/link";
import ui from "@/components/ui.module.css";
import { SubmitButton } from "@/components/SubmitButton";
import type { AccessContext } from "@/lib/access";
import type { ServerCtx } from "@/lib/server/context";
import { STAFF_FILTERS, type StaffFilter, type StaffMember, listStaff } from "@/lib/server/staff";
import { groupGrantsByRole } from "@/lib/staffRoles";
import { deactivateStaffAction, resendStaffInviteAction } from "../staff-actions";
import { RowMenu } from "@/components/RowMenu";
import { type CohortOption, EditPersonDialog, ManageRolesDialog } from "./StaffDialogs";
import { StaffRolesCell } from "./StaffRolesCell";
import clsx from "clsx";

const FILTER_LABELS: Record<StaffFilter, string> = {
  all: "All",
  facilitator: "Facilitators",
  assessor: "Assessors",
  moderator: "Moderators",
  external_evaluator: "Evaluators",
  sdp_admin: "Admins",
};

const DONE: Record<string, string> = {
  resent: "Invitation re-sent.",
  deactivated: "Account deactivated and signed out everywhere.",
};

function manageablePerson(p: StaffMember) {
  return {
    userId: p.userId,
    name: p.name,
    isLearner: p.isLearner,
    grants: p.grants.map((g) => ({
      id: g.id,
      role: g.role,
      cohortName: g.cohortName,
      expiresAt: g.expiresAt ? new Date(g.expiresAt).toISOString() : null,
      expired: g.expired,
    })),
  };
}

/**
 * Admin → People → Staff (design.md S8; §14, 2026-12-06): name, email, status tag
 * (own column; only people still setting up or deactivated get one), role summary
 * chips that open a modal (2026-12-22) and role filter chips.
 */
export async function StaffTab({
  ctx,
  actor,
  cohorts,
  filter: rawFilter,
  done,
  error,
}: {
  ctx: ServerCtx;
  actor: AccessContext;
  cohorts: CohortOption[];
  filter?: string;
  done?: string;
  error?: string;
}) {
  const filter = (STAFF_FILTERS as readonly string[]).includes(rawFilter ?? "")
    ? (rawFilter as StaffFilter)
    : "all";
  const staff = await listStaff(ctx, actor, filter);

  return (
    <>
      <div className={ui.spread}>
        <nav aria-label="Filter by role" className={ui.chips}>
          {STAFF_FILTERS.map((f) => (
            <Link
              key={f}
              href={`/admin/people?tab=staff&filter=${f}`}
              className={f === filter ? ui.chipActive : ui.chip}
              aria-current={f === filter ? "true" : undefined}
            >
              {FILTER_LABELS[f]}
            </Link>
          ))}
        </nav>
      </div>

      {done && DONE[done] ? (
        <p role="status" className={ui.bannerSuccess}>
          {DONE[done]}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className={ui.bannerError}>
          That action couldn&apos;t be completed.
        </p>
      ) : null}

      <div className={ui.tableWrap}>
        <table className={ui.table}>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Email</th>
              <th scope="col">Status</th>
              <th scope="col">Roles</th>
              <th scope="col">
                <span className={ui.srOnly}>Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {staff.length === 0 ? (
              <tr>
                <td colSpan={5} className={ui.muted}>
                  {filter === "all" ? "No staff yet. Use Invite staff to add your team." : "Nobody has this role yet."}
                </td>
              </tr>
            ) : (
              staff.map((p) => (
                <tr key={p.userId}>
                  <td>{p.name}</td>
                  <td>{p.email}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {p.pending === "invited" ? (
                      <span className={ui.chip}>✉ Invited</span>
                    ) : p.pending === "expired" ? (
                      <span className={clsx(ui.chip, ui.statusWarn)}>! Invite expired</span>
                    ) : p.deactivated ? (
                      <span className={clsx(ui.chip, ui.statusBad)}>✗ Deactivated</span>
                    ) : null}
                  </td>
                  <td>
                    <StaffRolesCell
                      name={p.name}
                      sections={groupGrantsByRole(p.grants)}
                      manage={
                        p.deactivated ? null : (
                          <ManageRolesDialog
                            selfId={actor.userId}
                            cohorts={cohorts}
                            person={manageablePerson(p)}
                          />
                        )
                      }
                    />
                  </td>
                  <td>
                    {p.deactivated ? null : (
                      <RowMenu label={`Actions for ${p.name}`}>
                          <EditPersonDialog
                            person={{ userId: p.userId, name: p.name, email: p.email, invited: Boolean(p.pending) }}
                          />
                          <ManageRolesDialog selfId={actor.userId} cohorts={cohorts} person={manageablePerson(p)} />
                          {p.pending ? (
                            <form action={resendStaffInviteAction}>
                              <input type="hidden" name="userId" value={p.userId} />
                              <SubmitButton type="submit" className={ui.textButton}>
                                Resend invitation
                              </SubmitButton>
                            </form>
                          ) : null}
                          {p.userId === actor.userId ? null : (
                            <>
                              <Link className={ui.textButton} href={`/admin/people/${p.userId}/recovery?tab=staff`}>
                                Start account recovery…
                              </Link>
                              <form action={deactivateStaffAction}>
                                <input type="hidden" name="userId" value={p.userId} />
                                <SubmitButton type="submit" className={ui.textButton}>
                                  Deactivate (signs them out and blocks access)
                                </SubmitButton>
                              </form>
                            </>
                          )}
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
