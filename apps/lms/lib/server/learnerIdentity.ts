import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { learnerIdentities } from "db";
import { type PiiKeyring, decryptPii, encryptPii, piiBlindIndex, readPiiKeyring } from "db/pii";
import { DEFAULT_TENANT_ID } from "db/tenancy";
import type { AccessContext, Requirement } from "@/lib/access";
import { type IdentityErrors, type IdentityInput, type IdType, checkIdentity } from "@/lib/learnerIdentity";
import { writeAudit } from "./audit";
import { authorize } from "./auth";
import type { ServerCtx } from "./context";
import { RATE_LIMITS, enforceRateLimit } from "./ratelimit";

/**
 * Certificate details for short-course learners (ADR-022): the name and SA ID
 * or passport printed on their GRIT Hub certificate. The number is encrypted
 * (bound to this table, column and row) with a blind index; it is never
 * logged, audited or shown on the public verify page.
 */

const TABLE = "learner_identities";
const COLUMN = "id_enc";
/** Setup isn't complete while these details are missing. */
const SETUP_USER: Requirement = { kind: "user", allowDuringSetup: true };

let keyring: PiiKeyring | undefined;
function pii(): PiiKeyring {
  keyring ??= readPiiKeyring(process.env);
  return keyring;
}

export class IdentityError extends Error {
  constructor(
    message: string,
    public readonly fieldErrors: IdentityErrors = {},
  ) {
    super(message);
    this.name = "IdentityError";
  }
}

export type Identity = {
  fullName: string;
  idType: IdType;
  idNumber: string;
  passportCountry: string | null;
  confirmed: boolean;
};

const tenantIs = (tenant: string) => eq(learnerIdentities.tenantId, tenant);

/** A learner's certificate details, decrypted (for their own form and for rendering their certificate). */
export async function identityFor(ctx: Pick<ServerCtx, "db">, userId: string): Promise<Identity | null> {
  const [row] = await ctx.db
    .select()
    .from(learnerIdentities)
    .where(and(eq(learnerIdentities.userId, userId), tenantIs(DEFAULT_TENANT_ID)));
  if (!row) return null;
  return {
    fullName: row.fullName,
    idType: row.idType,
    idNumber: decryptPii(pii(), row.idEnc, { table: TABLE, column: COLUMN, rowId: row.id }),
    passportCountry: row.passportCountry,
    confirmed: row.confirmedAt !== null,
  };
}

export async function readOwnIdentity(ctx: ServerCtx, actor: AccessContext | null): Promise<Identity | null> {
  const a = await authorize(ctx, actor, SETUP_USER, "identity.read");
  return identityFor(ctx, a.userId);
}

/** Save and confirm the learner's certificate details. */
export async function saveOwnIdentity(ctx: ServerCtx, actor: AccessContext | null, input: IdentityInput): Promise<void> {
  const a = await authorize(ctx, actor, SETUP_USER, "identity.save");
  await enforceRateLimit(ctx, RATE_LIMITS.setup, a.userId);
  const checked = checkIdentity(input);
  if ("errors" in checked) throw new IdentityError("Check the details below.", checked.errors);
  const v = checked.values;
  const [existing] = await ctx.db
    .select({ id: learnerIdentities.id })
    .from(learnerIdentities)
    .where(and(eq(learnerIdentities.userId, a.userId), tenantIs(DEFAULT_TENANT_ID)));
  const rowId = existing?.id ?? randomUUID();
  const fields = {
    fullName: v.fullName,
    idType: v.idType,
    idEnc: encryptPii(pii(), v.idNumber, { table: TABLE, column: COLUMN, rowId }),
    // Passports are scoped by issuing country; the index kinds are the QCTO profile's.
    idHash: v.idType === "sa_id" ? piiBlindIndex(pii(), "national_id", v.idNumber) : piiBlindIndex(pii(), "alternate_id", v.idNumber, v.passportCountry ?? ""),
    passportCountry: v.passportCountry,
    confirmedAt: ctx.now(),
  };
  if (existing) await ctx.db.update(learnerIdentities).set(fields).where(eq(learnerIdentities.id, rowId));
  else await ctx.db.insert(learnerIdentities).values({ id: rowId, tenantId: DEFAULT_TENANT_ID, userId: a.userId, ...fields });
  await writeAudit(ctx, {
    action: "identity.saved",
    actorId: a.userId,
    entityType: "learner_identity",
    entityId: rowId,
    after: { idType: v.idType },
  });
}
