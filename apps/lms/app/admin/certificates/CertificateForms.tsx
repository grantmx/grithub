"use client";

import { useActionState, useState } from "react";
import ui from "@/components/ui.module.css";
import type { FormState } from "../actions";
import { reissueAction, saveSignatoryAction } from "../certificate-actions";

function Status({ state }: { state: FormState }) {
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

/** The signatory printed on every certificate. */
export function SignatoryForm({
  current,
}: {
  current: { signatoryName: string; signatoryTitle: string; hasSignature: boolean } | null;
}) {
  const [state, action, pending] = useActionState(saveSignatoryAction, {});
  return (
    <form action={action} className={ui.stack} style={{ maxWidth: "40rem" }}>
      <Status state={state} />
      <div className={ui.field}>
        <label htmlFor="signatoryName" className={ui.label}>
          Signatory&apos;s name
        </label>
        <input placeholder=" " id="signatoryName" name="signatoryName" className={ui.input} defaultValue={current?.signatoryName} maxLength={120} required />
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
      <div>
        <button type="submit" className={ui.button} disabled={pending}>
          {pending ? "Saving…" : "Save signatory"}
        </button>
      </div>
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
        <button type="submit" className={ui.button} disabled={pending}>
          {pending ? "Saving…" : "Save corrected name"}
        </button>
        <button type="button" className={ui.secondary} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
