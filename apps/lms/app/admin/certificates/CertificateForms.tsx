"use client";

import { useActionState, useEffect, useState } from "react";
import { Dialog, DialogActions } from "@/components/Dialog";
import ui from "@/components/ui.module.css";
import type { FormState } from "../actions";
import { reissueAction, saveSignatoryAction } from "../certificate-actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";

function Status({ state }: { state: FormState }) {
  if (state.error)
    return (
      <Alert role="alert" tone="error">
        {state.error}
      </Alert>
    );
  if (state.success)
    return (
      <Alert role="status" tone="success">
        {state.success}
      </Alert>
    );
  return null;
}

type Signatory = { signatoryName: string; signatoryTitle: string; hasSignature: boolean } | null;

/**
 * "Signatory" at the top right of Admin → Certificates (design.md §14,
 * 2026-12-06): opens the signatory form in a dialog. On save the dialog
 * closes and the page shows the result.
 */
export function SignatoryDialog({ current }: { current: Signatory }) {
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
        Signatory
      </button>
      {done ? (
        // Full width, so it wraps below the heading row.
        <Alert role="status" tone="success" style={{ flexBasis: "100%", margin: 0 }}>
          {done}
        </Alert>
      ) : null}
      {open ? (
        <Dialog title="Signatory" onClose={() => setOpen(false)}>
          <SignatoryForm
            current={current}
            onCancel={() => setOpen(false)}
            onDone={(message) => {
              setOpen(false);
              setDone(message);
            }}
          />
        </Dialog>
      ) : null}
    </>
  );
}

/** The signatory printed on every certificate. */
function SignatoryForm({
  current,
  onCancel,
  onDone,
}: {
  current: Signatory;
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(saveSignatoryAction, {});
  useEffect(() => {
    if (state.success) onDone(state.success);
  }, [state, onDone]);
  return (
    <form action={action} className={ui.stack}>
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      <p className={ui.hint}>Printed on every short-course certificate, including ones already issued when they are downloaded again.</p>
      <div className={ui.field}>
        <label htmlFor="signatoryName" className={ui.label}>
          Signatory&apos;s name
        </label>
        <input placeholder=" " id="signatoryName" name="signatoryName" className={ui.input} defaultValue={current?.signatoryName} maxLength={120} required autoFocus />
      </div>
      <div className={ui.field}>
        <label htmlFor="signatoryTitle" className={ui.label}>
          Title
        </label>
        <input placeholder=" " id="signatoryTitle" name="signatoryTitle" className={ui.input} defaultValue={current?.signatoryTitle} maxLength={120} required />
        <p className={ui.hint}>For example: Hub Manager.</p>
      </div>
      <div className={ui.field}>
        <label htmlFor="signature" className={ui.label}>
          Signature image {current?.hasSignature ? "(replace)" : "(optional)"}
        </label>
        <input id="signature" name="signature" type="file" accept="image/png,image/jpeg" className={ui.input} />
        <p className={ui.hint}>A PNG or JPEG under 500 KB, ideally dark ink on a transparent or white background.</p>
      </div>
      {current?.hasSignature ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- private admin preview, served by our own route */}
          <img src="/admin/certificates/signature" alt="Current signature" style={{ maxWidth: 240, maxHeight: 90 }} />
          <label className={ui.checkbox}>
            <input type="checkbox" name="removeSignature" value="yes" />
            <span>Remove the signature image</span>
          </label>
        </>
      ) : null}
      <DialogActions>
        <button type="button" className={ui.secondary} onClick={onCancel}>
          Cancel
        </button>
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          {pending ? "Saving…" : "Save signatory"}
        </SubmitButton>
      </DialogActions>
    </form>
  );
}

/** "Correct name": same certificate number, new version (audited). */
export function ReissueForm({ certificateId, name, back }: { certificateId: string; name: string; back: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(reissueAction, {});
  if (!open && !state.error)
    return (
      <>
        {state.success ? <Status state={state} /> : null}
        <button type="button" className={ui.secondary} onClick={() => setOpen(true)}>
          Correct name
        </button>
      </>
    );
  return (
    <form action={action} className={ui.stack}>
      <Status state={state} />
      <input type="hidden" name="certificateId" value={certificateId} />
      <input type="hidden" name="back" value={back} />
      <div className={ui.field}>
        <label htmlFor={`name-${certificateId}`} className={ui.label}>
          Corrected name
        </label>
        <input placeholder=" " id={`name-${certificateId}`} name="name" className={ui.input} defaultValue={name} maxLength={120} required />
      </div>
      <div className={ui.row}>
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          {pending ? "Saving…" : "Save corrected name"}
        </SubmitButton>
        <button type="button" className={ui.secondary} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
