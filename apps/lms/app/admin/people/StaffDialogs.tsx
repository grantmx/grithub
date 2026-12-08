"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useActionState, useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Dialog, DialogActions } from "@/components/Dialog";
import { SubmitButton } from "@/components/SubmitButton";
import ui from "@/components/ui.module.css";
import type { StaffRole } from "@/lib/access";
import {
  ALL_COHORTS_ROLES,
  GLOBAL_ROLES,
  GRANTABLE_ROLES,
  type GrantableRole,
  ROLE_LABELS,
  grantLabel,
} from "@/lib/staffRoles";
import {
  type StaffFormState,
  grantRoleAction,
  inviteStaffAction,
  revokeRoleAction,
  updatePersonAction,
} from "../staff-actions";

/**
 * Admin → People → Staff dialogs (design.md §14, 2026-12-06): "Invite staff"
 * and "Manage roles". Assigning an assessor to a cohort that already has one
 * asks first, then replaces.
 */

export type CohortOption = { id: string; name: string };

export type DialogGrant = {
  id: string;
  role: StaffRole;
  cohortName: string | null;
  expiresAt: string | null;
  expired: boolean;
};

export type DialogPerson = {
  userId: string;
  name: string;
  isLearner: boolean;
  grants: DialogGrant[];
};

/**
 * Dialogs open from inside the row's ⋯ menu, so render them at the body.
 * Only mounted after a click, so `document` always exists.
 */
function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}

function Banner({ state }: { state: StaffFormState }) {
  if (state.error)
    return (
      <p role="alert" className={ui.bannerError}>
        {state.error}
      </p>
    );
  if (state.success)
    return (
      <p role="status" className={ui.bannerSuccess}>
        {state.success}
      </p>
    );
  return null;
}

/**
 * Submit through the action without React's automatic form reset, so the
 * fields keep their values when the server asks to confirm a replacement.
 */
function useStaffForm(action: (s: StaffFormState, f: FormData) => Promise<StaffFormState>) {
  const [state, dispatch, pending] = useActionState(action, {});
  const [, startTransition] = useTransition();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(e.currentTarget, submitter);
    startTransition(() => dispatch(data));
  };
  return { state, pending, onSubmit };
}

const todayIso = () => new Date().toISOString().slice(0, 10);

/** Role select, then cohorts, "All cohorts" or the evaluator's last day. */
function RoleFields({ cohorts, idPrefix }: { cohorts: CohortOption[]; idPrefix: string }) {
  const [role, setRole] = useState<GrantableRole>("facilitator");
  const [all, setAll] = useState(false);
  const global = GLOBAL_ROLES.includes(role);
  const canAll = ALL_COHORTS_ROLES.includes(role);
  return (
    <>
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`${idPrefix}-role`}>
          Role
        </label>
        <select
          id={`${idPrefix}-role`}
          name="role"
          className={ui.select}
          value={role}
          onChange={(e) => {
            setRole(e.target.value as GrantableRole);
            setAll(false);
          }}
        >
          {GRANTABLE_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </div>
      {role === "sdp_admin" ? (
        <p className={ui.hint}>Full admin access to every cohort, course and person.</p>
      ) : null}
      {role === "external_evaluator" ? (
        <div className={ui.field}>
          <label className={ui.label} htmlFor={`${idPrefix}-expires`}>
            Last day of access
          </label>
          <input
            id={`${idPrefix}-expires`}
            name="expiresOn"
            type="date"
            min={todayIso()}
            className={ui.input}
            required
          />
          <p className={ui.hint}>Read-only evidence access. It ends automatically after this day.</p>
        </div>
      ) : null}
      {!global ? (
        <fieldset className={ui.stack} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className={ui.label}>Cohorts</legend>
          {role === "assessor" ? (
            <p className={ui.hint}>Each cohort has one assessor.</p>
          ) : null}
          {canAll ? (
            <label className={ui.checkbox}>
              <input
                type="checkbox"
                name="allCohorts"
                checked={all}
                onChange={(e) => setAll(e.target.checked)}
              />
              <span>All cohorts</span>
            </label>
          ) : null}
          {cohorts.length === 0 ? (
            <p className={ui.muted}>
              No cohorts yet. <Link href="/admin/cohorts">Create a cohort</Link> first.
            </p>
          ) : (
            cohorts.map((c) => (
              <label key={c.id} className={ui.checkbox}>
                <input type="checkbox" name="cohortId" value={c.id} disabled={canAll && all} />
                <span>{c.name}</span>
              </label>
            ))
          )}
        </fieldset>
      ) : null}
    </>
  );
}

/** "Thandi Mokoena is the assessor for 2027-A." + Replace / Cancel. */
function ReplaceConfirm({
  state,
  pending,
  onCancel,
}: {
  state: StaffFormState;
  pending: boolean;
  onCancel: () => void;
}) {
  if (!state.needsConfirm) return null;
  return (
    <div role="alert" className={ui.bannerInfo}>
      <p style={{ margin: 0 }}>
        <strong>Replace the current assessor?</strong>
      </p>
      <ul>
        {state.needsConfirm.map((c) => (
          <li key={c.cohortId}>
            {c.currentName} is the assessor for {c.cohortName}.
          </li>
        ))}
      </ul>
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton name="replaceAssessor" value="1" className={ui.button} pending={pending}>
          Replace assessor
        </SubmitButton>
      </DialogActions>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Invite staff
// ---------------------------------------------------------------------------

export function InviteStaffDialog({ cohorts }: { cohorts: CohortOption[] }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className={ui.button}
        onClick={() => {
          setDone(null);
          setOpen(true);
        }}
      >
        Invite staff
      </button>
      {done ? (
        <p role="status" className={ui.bannerSuccess} style={{ flexBasis: "100%", margin: 0 }}>
          {done}
        </p>
      ) : null}
      {open ? (
        <Dialog title="Invite staff" onClose={() => setOpen(false)}>
          <InviteStaffForm
            cohorts={cohorts}
            onCancel={() => setOpen(false)}
            onDone={(m) => {
              setOpen(false);
              setDone(m);
            }}
          />
        </Dialog>
      ) : null}
    </>
  );
}

function InviteStaffForm({
  cohorts,
  onCancel,
  onDone,
}: {
  cohorts: CohortOption[];
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const { state, pending, onSubmit } = useStaffForm(inviteStaffAction);
  useEffect(() => {
    if (state.success) onDone(state.success);
  }, [state, onDone]);
  return (
    <form onSubmit={onSubmit} className={ui.stack}>
      <Banner state={state} />
      <div className={ui.field}>
        <label className={ui.label} htmlFor="staff-name">
          Full name
        </label>
        <input
          placeholder=" "
          id="staff-name"
          name="name"
          className={ui.input}
          maxLength={120}
          required
          autoComplete="off"
          autoFocus
        />
      </div>
      <div className={ui.field}>
        <label className={ui.label} htmlFor="staff-email">
          Email
        </label>
        <input
          placeholder=" "
          id="staff-email"
          name="email"
          type="email"
          className={ui.input}
          required
          autoComplete="off"
        />
      </div>
      <RoleFields cohorts={cohorts} idPrefix="invite" />
      <p className={ui.hint}>
        New people get a setup link that works for 72 hours. If they already have an account, the role is added
        and we email them.
      </p>
      {state.needsConfirm ? (
        <ReplaceConfirm state={state} pending={pending} onCancel={onCancel} />
      ) : (
        <DialogActions>
          <button type="button" className={ui.secondary} onClick={onCancel}>
            Cancel
          </button>
          <SubmitButton className={ui.button} pending={pending}>
            {pending ? "Sending…" : "Send invitation"}
          </SubmitButton>
        </DialogActions>
      )}
    </form>
  );
}

// ---------------------------------------------------------------------------
// Manage roles
// ---------------------------------------------------------------------------

export function ManageRolesDialog({
  person,
  cohorts,
  selfId,
}: {
  person: DialogPerson;
  cohorts: CohortOption[];
  selfId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={ui.textButton} onClick={() => setOpen(true)}>
        Manage roles
      </button>
      {open ? (
        <Portal>
          <Dialog title={`Roles for ${person.name}`} onClose={() => setOpen(false)}>
            <div className={ui.stack}>
              <GrantList person={person} selfId={selfId} />
              <h3 style={{ margin: 0 }}>
                Add a role
              </h3>
              <AddRoleForm person={person} cohorts={cohorts} onClose={() => setOpen(false)} />
            </div>
          </Dialog>
        </Portal>
      ) : null}
    </>
  );
}

function GrantList({ person, selfId }: { person: DialogPerson; selfId: string }) {
  const [state, dispatch, pending] = useActionState(revokeRoleAction, {});
  const [removing, setRemoving] = useState<string | null>(null);
  const target = person.grants.find((g) => g.id === removing);
  const last = person.grants.length === 1;
  return (
    <div className={ui.stack}>
      <Banner state={state} />
      {person.grants.length === 0 ? (
        <p className={ui.muted}>No roles.</p>
      ) : (
        <ul className={ui.stack} style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {person.grants.map((g) => {
            const own = g.role === "sdp_admin" && person.userId === selfId;
            return (
              <li key={g.id} className={ui.spread}>
                <span>{grantLabel(g)}</span>
                {g.role === "super_admin" ? (
                  <span className={ui.hint}>Changed by the platform owner only</span>
                ) : own ? (
                  <span className={ui.hint}>Another SDP admin must remove this</span>
                ) : (
                  <button
                    type="button"
                    className={ui.textButton}
                    onClick={() => setRemoving(g.id)}
                    aria-label={`Remove ${grantLabel(g)}`}
                  >
                    Remove
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {target ? (
        <form
          action={(f) => {
            dispatch(f);
            setRemoving(null);
          }}
          className={ui.stack}
        >
          <input type="hidden" name="grantId" value={target.id} />
          <p style={{ margin: 0 }}>
            Remove <strong>{grantLabel(target)}</strong> from {person.name}?
          </p>
          {last && !person.isLearner ? (
            <label className={ui.checkbox}>
              <input type="checkbox" name="deactivate" />
              <span>This is their last role. Also deactivate the account (signs them out everywhere).</span>
            </label>
          ) : null}
          <DialogActions>
            <button type="button" className={ui.secondary} onClick={() => setRemoving(null)}>
              Cancel
            </button>
            <SubmitButton className={ui.button} pending={pending}>
              Remove role
            </SubmitButton>
          </DialogActions>
        </form>
      ) : null}
    </div>
  );
}

function AddRoleForm({
  person,
  cohorts,
  onClose,
}: {
  person: DialogPerson;
  cohorts: CohortOption[];
  onClose: () => void;
}) {
  const { state, pending, onSubmit } = useStaffForm(grantRoleAction);
  // A fresh form after each successful add (new key resets the fields).
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState(state);
  const [dismissed, setDismissed] = useState(false);
  if (state !== seen) {
    // A new result: show it, and start a fresh form after a success.
    setSeen(state);
    setDismissed(false);
    if (state.success) setRound((n) => n + 1);
  }
  const shown: StaffFormState = dismissed ? {} : state;
  return (
    <form key={round} onSubmit={onSubmit} className={ui.stack}>
      <Banner state={shown} />
      <input type="hidden" name="userId" value={person.userId} />
      <RoleFields cohorts={cohorts} idPrefix={`add-${person.userId}`} />
      {shown.needsConfirm ? (
        <ReplaceConfirm state={shown} pending={pending} onCancel={() => setDismissed(true)} />
      ) : (
        <DialogActions>
          <button type="button" className={ui.secondary} onClick={onClose}>
            Done
          </button>
          <SubmitButton className={ui.button} pending={pending}>
            {pending ? "Adding…" : "Add role"}
          </SubmitButton>
        </DialogActions>
      )}
    </form>
  );
}

// ---------------------------------------------------------------------------
// Edit details (staff and learners)
// ---------------------------------------------------------------------------

/**
 * People → ⋯ → Edit details: fix a name or email address, e.g. a typo in an
 * invitation. A changed email sends a fresh invitation to people still setting
 * up; the old link stops working.
 */
export function EditPersonDialog({
  person,
}: {
  person: { userId: string; name: string; email: string; invited: boolean };
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={ui.textButton} onClick={() => setOpen(true)}>
        Edit details
      </button>
      {open ? (
        <Portal>
          <Dialog title={`Edit details: ${person.name}`} onClose={() => setOpen(false)}>
            <EditPersonForm person={person} onCancel={() => setOpen(false)} />
          </Dialog>
        </Portal>
      ) : null}
    </>
  );
}

function EditPersonForm({
  person,
  onCancel,
}: {
  person: { userId: string; name: string; email: string; invited: boolean };
  onCancel: () => void;
}) {
  const { state, pending, onSubmit } = useStaffForm(updatePersonAction);
  const idp = `edit-${person.userId}`;
  return (
    <form onSubmit={onSubmit} className={ui.stack}>
      <Banner state={state} />
      <input type="hidden" name="userId" value={person.userId} />
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`${idp}-name`}>
          Full name
        </label>
        <input
          placeholder=" "
          id={`${idp}-name`}
          name="name"
          className={ui.input}
          maxLength={120}
          defaultValue={person.name}
          required
          autoComplete="off"
          autoFocus
        />
      </div>
      <div className={ui.field}>
        <label className={ui.label} htmlFor={`${idp}-email`}>
          Email
        </label>
        <input
          placeholder=" "
          id={`${idp}-email`}
          name="email"
          type="email"
          className={ui.input}
          defaultValue={person.email}
          required
          autoComplete="off"
        />
      </div>
      <p className={ui.hint}>
        {person.invited
          ? "Changing the email sends a new invitation to the new address. The old link stops working."
          : "Changing the email changes the address they sign in with. Their passkeys keep working."}
      </p>
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          {state.success ? "Close" : "Cancel"}
        </button>
        <SubmitButton className={ui.button} pending={pending}>
          {pending ? "Saving…" : "Save details"}
        </SubmitButton>
      </DialogActions>
    </form>
  );
}
