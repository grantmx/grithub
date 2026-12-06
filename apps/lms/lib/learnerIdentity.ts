import { PASSPORT_COUNTRIES } from "./countries";
import { checkSaId } from "./qctoProfile";

/**
 * The name and identity document printed on a short-course certificate
 * (ADR-022; design.md §14, 2026-12-06). Pure validation shared by the setup
 * form and the server. No I/O.
 */

export type IdType = "sa_id" | "passport";

export type IdentityInput = {
  fullName: string;
  idType: string;
  idNumber: string;
  passportCountry: string;
};

export type IdentityValues = {
  fullName: string;
  idType: IdType;
  /** SA ID: 13 digits. Passport: upper case, no spaces. */
  idNumber: string;
  passportCountry: string | null;
};

export type IdentityErrors = Partial<Record<keyof IdentityInput, string>>;

/** Collapse spaces; keep the learner's own capitals (names are printed as typed). */
export const cleanName = (s: string) => s.replace(/\s+/g, " ").trim();

export function checkIdentity(input: IdentityInput): { values: IdentityValues } | { errors: IdentityErrors } {
  const errors: IdentityErrors = {};
  const fullName = cleanName(input.fullName);
  if (fullName.length < 2 || fullName.length > 120) errors.fullName = "Enter your full name as it should appear on your certificate.";
  else if (!/\p{L}/u.test(fullName)) errors.fullName = "Enter your name in letters.";

  const idType = input.idType === "sa_id" || input.idType === "passport" ? input.idType : null;
  if (!idType) errors.idType = "Choose South African ID or passport.";

  let idNumber = input.idNumber.replace(/\s/g, "");
  let passportCountry: string | null = null;
  if (idType === "sa_id") {
    const check = checkSaId(idNumber);
    if ("error" in check) errors.idNumber = check.error;
  } else if (idType === "passport") {
    idNumber = idNumber.toUpperCase();
    if (!/^[A-Z0-9]{5,20}$/.test(idNumber)) errors.idNumber = "A passport number has 5 to 20 letters and digits.";
    passportCountry = input.passportCountry.trim().toUpperCase();
    if (!PASSPORT_COUNTRIES.includes(passportCountry)) errors.passportCountry = "Choose the country that issued your passport.";
  }
  if (Object.keys(errors).length) return { errors };
  return { values: { fullName, idType: idType!, idNumber, passportCountry } };
}
