"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ErrorSummary, RadioGroup, SelectField, TextField } from "@/components/profile/fields";
import {
  AboutFields,
  BackgroundFields,
  ContactFields,
  FIELD_LABELS,
} from "@/components/profile/ProfileParts";
import ui from "@/components/ui.module.css";
import type { CodeLists, ProfilePart, ProfileValues } from "@/lib/qctoProfile";
import type { SharingConsent } from "@/lib/popia";
import type { IdType } from "@/lib/learnerIdentity";
import {
  type ProfileFormState,
  confirmProfile,
  saveIdentity,
  saveConsent,
  saveDetails,
  saveProfilePart,
} from "./actions";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert } from "@/components/Alert";

export function DetailsForm({
  displayName,
  email,
}: {
  displayName: string;
  email: string;
}) {
  const [state, action, pending] = useActionState(saveDetails, {});
  return (
    <form action={action} className={ui.stack}>
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      <div className={ui.field}>
        <label htmlFor="displayName" className={ui.label}>
          Your name
        </label>
        <input
          placeholder=" "
          id="displayName"
          name="displayName"
          className={ui.input}
          defaultValue={displayName}
          maxLength={120}
          required
          autoComplete="name"
        />
      </div>
      <div className={ui.field}>
        <span className={ui.label}>Email</span>
        <p className={ui.muted}>{email}</p>
        <p className={ui.hint}>
          If this is wrong, contact your facilitator before continuing.
        </p>
      </div>
      <div className={ui.row}>
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          Continue →
        </SubmitButton>
      </div>
    </form>
  );
}

export function ConsentForm({
  version,
  qcto,
  backHref,
}: {
  version: string;
  /** Learners only: the separate QCTO sharing consent. */
  qcto?: SharingConsent;
  backHref: string;
}) {
  const [state, action, pending] = useActionState(saveConsent, {});
  return (
    <form action={action} className={ui.stack}>
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      <input type="hidden" name="noticeVersion" value={version} />
      <label className={ui.checkbox}>
        <input type="checkbox" name="accept" value="yes" required />
        <span>
          I have read this notice and I agree to the processing of my personal
          information as described.
        </span>
      </label>
      {qcto ? (
        <>
          <input type="hidden" name="qctoVersion" value={qcto.version} />
          <label className={ui.checkbox}>
            <input
              type="checkbox"
              name="qctoSharing"
              value="yes"
              required
              aria-describedby="qcto-why"
            />
            <span>{qcto.statement}</span>
          </label>
          <p id="qcto-why" className={ui.hint}>
            {qcto.whyRequired}
          </p>
        </>
      ) : null}
      <div className={ui.spread}>
        <Link href={backHref} className={ui.secondary}>
          ← Back
        </Link>
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          Continue →
        </SubmitButton>
      </div>
    </form>
  );
}

/** One part of the QCTO profile step; saved on Continue. */
export function ProfilePartForm({
  part,
  values,
  lists,
  initialArea,
  email,
  backHref,
}: {
  part: ProfilePart;
  values: ProfileValues;
  lists: CodeLists;
  initialArea: { code: string; label: string } | null;
  email: string;
  backHref: string;
}) {
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(
    saveProfilePart,
    {},
  );
  const v = state.values ?? values;
  const errors = state.fieldErrors ?? {};
  const area =
    state.values && v.statssaAreaCode
      ? { code: v.statssaAreaCode, label: state.areaLabel || v.statssaAreaCode }
      : state.values
        ? null
        : initialArea;
  return (
    <form
      key={state.attempt ?? 0}
      action={action}
      className={ui.stack}
      noValidate
    >
      <ErrorSummary
        message={state.error}
        errors={errors}
        labels={FIELD_LABELS}
      />
      <input type="hidden" name="part" value={part} />
      {part === "about" ? (
        <AboutFields values={v} lists={lists} errors={errors} />
      ) : part === "contact" ? (
        <ContactFields
          values={v}
          lists={lists}
          errors={errors}
          initialArea={area}
          email={email}
        />
      ) : (
        <BackgroundFields values={v} lists={lists} errors={errors} />
      )}
      <div className={ui.spread}>
        <Link href={backHref} className={ui.secondary}>
          ← Back
        </Link>
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          {pending ? "Saving…" : "Continue →"}
        </SubmitButton>
      </div>
    </form>
  );
}

export function ConfirmProfileForm({ backHref }: { backHref: string }) {
  const [state, action, pending] = useActionState(confirmProfile, {});
  return (
    <form action={action} className={ui.stack}>
      {state.error ? (
        <Alert role="alert" tone="error">
          {state.error}
        </Alert>
      ) : null}
      <label className={ui.checkbox}>
        <input type="checkbox" name="confirm" value="yes" required />
        <span>These details are correct and match my identity document.</span>
      </label>
      <p className={ui.hint}>
        After you confirm, only your facilitator or the training provider can
        change them.
      </p>
      <div className={ui.spread}>
        <Link href={backHref} className={ui.secondary}>
          ← Back
        </Link>
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          Confirm →
        </SubmitButton>
      </div>
    </form>
  );
}

const IDENTITY_LABELS: Record<string, string> = {
  fullName: "Name on your certificate",
  idType: "Identity document",
  idNumber: "Number",
  passportCountry: "Country that issued it",
};

/**
 * Certificate details for short courses (ADR-022; design.md §14, 2026-12-06):
 * the name exactly as it should be printed, and an SA ID or a passport. The
 * full number is printed on the PDF only, never on the public verify page.
 */
export function CertificateDetailsForm({
  initial,
  countries,
  backHref,
  next,
  submitLabel = "Continue →",
}: {
  initial: { fullName: string; idType: IdType | ""; idNumber: string; passportCountry: string };
  countries: { code: string; name: string }[];
  backHref?: string;
  next?: string;
  submitLabel?: string;
}) {
  const [state, action, pending] = useActionState(saveIdentity, {});
  const v = state.values ?? initial;
  const [idType, setIdType] = useState<string>(v.idType);
  const e = state.fieldErrors ?? {};
  return (
    <form key={state.attempt ?? 0} action={action} className={ui.stack} noValidate>
      <ErrorSummary message={state.error} errors={state.fieldErrors} labels={IDENTITY_LABELS} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <TextField
        name="fullName"
        label={IDENTITY_LABELS.fullName!}
        hint="Spell it exactly as you want it printed, e.g. Thandiwe Nomsa Mokoena."
        defaultValue={v.fullName}
        error={e.fullName}
        maxLength={120}
        autoComplete="name"
        required
      />
      <RadioGroup
        name="idType"
        legend={IDENTITY_LABELS.idType!}
        options={[
          { code: "sa_id", label: "South African ID" },
          { code: "passport", label: "Passport" },
        ]}
        value={idType}
        onChange={setIdType}
        error={e.idType}
      />
      {idType ? (
        <TextField
          name="idNumber"
          label={idType === "sa_id" ? "ID number" : "Passport number"}
          hint={idType === "sa_id" ? "13 digits." : undefined}
          defaultValue={v.idNumber}
          error={e.idNumber}
          inputMode={idType === "sa_id" ? "numeric" : "text"}
          autoComplete="off"
          maxLength={idType === "sa_id" ? 13 : 20}
          required
        />
      ) : null}
      {idType === "passport" ? (
        <SelectField
          name="passportCountry"
          label={IDENTITY_LABELS.passportCountry!}
          options={countries.map((c) => ({ code: c.code, label: c.name }))}
          defaultValue={v.passportCountry}
          error={e.passportCountry}
        />
      ) : null}
      <p className={ui.hint}>
        Your certificate shows this number so an employer can match it to you. The public page that checks a
        certificate never shows it.
      </p>
      <div className={backHref ? ui.spread : ui.row}>
        {backHref ? (
          <Link href={backHref} className={ui.secondary}>
            ← Back
          </Link>
        ) : null}
        <SubmitButton type="submit" className={ui.button} disabled={pending}>
          {submitLabel}
        </SubmitButton>
      </div>
    </form>
  );
}
