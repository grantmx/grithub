import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, tenantId, tenantKey, updatedAt } from "./columns";
import { orderLineKind, orderStatus, qualificationStatus, seatStatus } from "./enums";
import { qualifications } from "./curriculum";
import { enrolments, users } from "./people";

/**
 * Buying courses with PayFast (docs/lms/bundles-and-payments.md, ADR-024).
 * Paystack replaced PayFast on 2026-12-14 and PayFast replaced it again on
 * 2026-12-24 (the Paystack account was cancelled). PayFast's ITN, confirmed
 * by its validate call, is the only proof of payment; fulfilment is one
 * transaction per order (lib/server/orders.ts). No card data is ever stored:
 * PayFast hosts the payment page.
 */

/** Order numbers shown to people: GRIT-1001, GRIT-1002, … (prefix in apps/lms/lib/tenant.ts). */
export const orderNumberSeq = pgSequence("order_number_seq", { startWith: 1001 });

export const orders = pgTable(
  "orders",
  {
    id: id(),
    tenantId: tenantId(),
    number: integer()
      .notNull()
      .default(sql`nextval('order_number_seq')`),
    buyerUserId: uuid()
      .notNull()
      .references(() => users.id),
    status: orderStatus().notNull().default("pending"),
    // Computed on the server from the order lines; never taken from the browser.
    totalCents: integer().notNull(),
    currency: text().notNull().default("ZAR"),
    // PayFast's pf_payment_id: the payment that paid the order.
    payfastPaymentId: text(),
    // Legacy: the Paystack reference ("GRIT-1001-…") of an order paid between
    // 2026-12-14 and 2026-12-24. Nothing writes it any more; it stays as the
    // record of those payments (dropped in a later migration, if ever, once
    // no deployed version reads it).
    paystackReference: text(),
    paidAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    refundedAt: timestamp({ withTimezone: true }),
    // Why an SDP admin marked it refunded (shown on the admin order page).
    refundReason: text(),
    // The order confirmation email; a daily job retries it until it is sent.
    confirmationSentAt: timestamp({ withTimezone: true }),
    // Phase 4: GRIT Hub's receipt from Please Invoice Me (PIM). The company
    // name is optional, from the Who page, printed under the buyer's name.
    receiptCompany: text(),
    pimReceiptId: text(),
    receiptNumber: text(),
    receiptUrl: text(),
    receiptIssuedAt: timestamp({ withTimezone: true }),
    receiptAttempts: integer().notNull().default(0),
    receiptLastAttemptAt: timestamp({ withTimezone: true }),
    // Why the last attempt failed, as a short code (never a response body).
    receiptError: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("orders_tenant_number_uq").on(tenantKey(t.tenantId), t.number),
    uniqueIndex("orders_payfast_payment_uq")
      .on(t.payfastPaymentId)
      .where(sql`${t.payfastPaymentId} IS NOT NULL`),
    uniqueIndex("orders_paystack_reference_uq")
      .on(t.paystackReference)
      .where(sql`${t.paystackReference} IS NOT NULL`),
    index("orders_buyer_idx").on(t.buyerUserId),
    index("orders_status_idx").on(t.status, t.createdAt),
    index("orders_receipt_waiting_idx")
      .on(t.paidAt)
      .where(sql`${t.status} = 'paid' AND ${t.receiptNumber} IS NULL`),
    check("orders_total_positive", sql`${t.totalCents} > 0`),
    check("orders_currency_zar", sql`${t.currency} = 'ZAR'`),
    check(
      "orders_paid_has_payment",
      sql`${t.status} NOT IN ('paid', 'refunded') OR (${t.paidAt} IS NOT NULL AND (${t.paystackReference} IS NOT NULL OR ${t.payfastPaymentId} IS NOT NULL))`,
    ),
    check(
      "orders_refunded_at_status",
      sql`(${t.status} = 'refunded') = (${t.refundedAt} IS NOT NULL)`,
    ),
    check(
      "orders_receipt_company_length",
      sql`${t.receiptCompany} IS NULL OR char_length(${t.receiptCompany}) BETWEEN 1 AND 200`,
    ),
    check(
      "orders_receipt_issued",
      sql`(${t.receiptNumber} IS NULL) = (${t.receiptIssuedAt} IS NULL) AND (${t.receiptNumber} IS NULL) = (${t.receiptUrl} IS NULL) AND (${t.receiptNumber} IS NULL) = (${t.pimReceiptId} IS NULL)`,
    ),
    check("orders_receipt_url_https", sql`${t.receiptUrl} IS NULL OR ${t.receiptUrl} LIKE 'https://%'`),
    check("orders_receipt_error_length", sql`${t.receiptError} IS NULL OR char_length(${t.receiptError}) <= 60`),
    check(
      "orders_refund_reason_length",
      sql`${t.refundReason} IS NULL OR char_length(${t.refundReason}) BETWEEN 1 AND 500`,
    ),
  ],
);

/**
 * A named set of courses sold together (phase 2; design.md §14, 2026-12-13).
 * Priced at the sum of its sellable courses' listed prices (no discount),
 * computed when it is shown or bought, never stored. "active" = published;
 * it is only on sale with at least 2 sellable courses. Never deleted: order
 * lines point at it.
 */
export const bundles = pgTable(
  "bundles",
  {
    id: id(),
    tenantId: tenantId(),
    title: text().notNull(),
    summary: text(),
    // Same rules as course covers (lib/server/courseCover.ts): private Blob key + alt text.
    coverBlobKey: text(),
    coverAlt: text(),
    status: qualificationStatus().notNull().default("draft"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("bundles_title_length", sql`char_length(${t.title}) BETWEEN 2 AND 120`),
    check("bundles_summary_length", sql`${t.summary} IS NULL OR char_length(${t.summary}) <= 300`),
    check("bundles_cover_alt", sql`(${t.coverBlobKey} IS NULL) = (${t.coverAlt} IS NULL)`),
    index("bundles_status_idx").on(t.status),
  ],
);

/** The courses in a bundle, in the order the bundle page lists them. */
export const bundleCourses = pgTable(
  "bundle_courses",
  {
    id: id(),
    tenantId: tenantId(),
    bundleId: uuid()
      .notNull()
      .references(() => bundles.id),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("bundle_courses_tenant_bundle_course_uq").on(tenantKey(t.tenantId), t.bundleId, t.qualificationId),
    index("bundle_courses_course_idx").on(t.qualificationId),
  ],
);

/**
 * What an order buys: one line per course. The title and price are copied
 * when the order is created, so the order (and later the receipt) stays
 * right if the course changes. A course bought in a bundle has kind
 * "bundle", the bundle's id and a copy of its title.
 */
export const orderLines = pgTable(
  "order_lines",
  {
    id: id(),
    tenantId: tenantId(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id),
    kind: orderLineKind().notNull().default("course"),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id),
    quantity: integer().notNull().default(1),
    unitCents: integer().notNull(),
    title: text().notNull(),
    bundleId: uuid().references(() => bundles.id),
    bundleTitle: text(),
    // Phase 3: is one of the places on this line for the buyer? The rest of
    // the quantity is one place for each person in order_recipients.
    buyerIncluded: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    index("order_lines_order_idx").on(t.orderId),
    // ::text, so the check doesn't use the enum value added in the same migration.
    check(
      "order_lines_bundle",
      sql`(${t.kind}::text = 'bundle') = (${t.bundleId} IS NOT NULL) AND (${t.bundleId} IS NULL) = (${t.bundleTitle} IS NULL)`,
    ),
    check("order_lines_quantity", sql`${t.quantity} BETWEEN 1 AND 100`),
    check("order_lines_unit_cents", sql`${t.unitCents} >= 0`),
    check("order_lines_title_length", sql`char_length(${t.title}) BETWEEN 1 AND 300`),
  ],
);

/**
 * Someone the buyer is buying for (phase 3; design.md §14, 2026-12-13). They
 * get one place on every line of the order and a claim link by email: only
 * an account with this email can claim it. The link (a random token, only its
 * SHA-256 is stored) works for 30 days; Resend issues a new one. Give to
 * someone else adds a new recipient for the unclaimed places and sets
 * replaced_at here, which stops this link at once.
 */
export const orderRecipients = pgTable(
  "order_recipients",
  {
    id: id(),
    tenantId: tenantId(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id),
    name: text().notNull(),
    email: text().notNull(),
    tokenHash: text(),
    tokenExpiresAt: timestamp({ withTimezone: true }),
    emailSentAt: timestamp({ withTimezone: true }),
    claimedAt: timestamp({ withTimezone: true }),
    claimedUserId: uuid().references(() => users.id),
    replacedAt: timestamp({ withTimezone: true }),
    // Set when an SDP admin moved a place to this person: why (admin order page only).
    moveReason: text(),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("order_recipients_order_idx").on(t.orderId),
    uniqueIndex("order_recipients_token_uq")
      .on(t.tokenHash)
      .where(sql`${t.tokenHash} IS NOT NULL`),
    index("order_recipients_waiting_idx")
      .on(sql`lower(${t.email})`)
      .where(sql`${t.claimedAt} IS NULL AND ${t.replacedAt} IS NULL`),
    check("order_recipients_name_length", sql`char_length(${t.name}) BETWEEN 1 AND 120`),
    check("order_recipients_email_length", sql`char_length(${t.email}) BETWEEN 3 AND 254`),
    check("order_recipients_claimed", sql`(${t.claimedAt} IS NULL) = (${t.claimedUserId} IS NULL)`),
    check(
      "order_recipients_move_reason",
      sql`${t.moveReason} IS NULL OR char_length(${t.moveReason}) BETWEEN 3 AND 500`,
    ),
    check("order_recipients_token", sql`(${t.tokenHash} IS NULL) = (${t.tokenExpiresAt} IS NULL)`),
  ],
);

/**
 * One place on a course, per person, created when an order is paid. A short
 * course seat is placed at once (the holder is enrolled on the open cohort).
 * An accredited seat stays "claimed" until staff enrol the holder in a
 * cohort of that programme; a trigger on enrolments (migration 0038) then
 * marks it placed. Refunding the order withdraws the seat.
 *
 * Phase 3: a place bought for someone else starts "unclaimed" with no
 * holder, linked to its recipient, until they claim it.
 */
export const seats = pgTable(
  "seats",
  {
    id: id(),
    tenantId: tenantId(),
    orderLineId: uuid()
      .notNull()
      .references(() => orderLines.id),
    qualificationId: uuid()
      .notNull()
      .references(() => qualifications.id),
    userId: uuid().references(() => users.id),
    recipientId: uuid().references(() => orderRecipients.id),
    status: seatStatus().notNull().default("claimed"),
    enrolmentId: uuid().references(() => enrolments.id),
    placedAt: timestamp({ withTimezone: true }),
    withdrawnAt: timestamp({ withTimezone: true }),
    // Bundles in monthly groups (ADR-025): the previous course's seat. This seat
    // stays claimed, and off staff's Paid seats list, until that course is
    // completed or its group closes; then it is placed in the next group. Kept
    // after placement as a record of the bundle order.
    waitsForSeatId: uuid().references((): AnyPgColumn => seats.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("seats_order_line_idx").on(t.orderLineId),
    index("seats_waits_for_idx").on(t.waitsForSeatId).where(sql`${t.waitsForSeatId} IS NOT NULL`),
    index("seats_user_idx").on(t.userId),
    index("seats_recipient_idx").on(t.recipientId),
    index("seats_waiting_idx")
      .on(t.qualificationId)
      .where(sql`${t.status} = 'claimed'`),
    check(
      "seats_placed_has_enrolment",
      sql`${t.status} <> 'placed' OR (${t.enrolmentId} IS NOT NULL AND ${t.placedAt} IS NOT NULL)`,
    ),
    check(
      "seats_holder",
      sql`${t.status} = 'withdrawn' OR (${t.status} = 'unclaimed') = (${t.userId} IS NULL)`,
    ),
    check(
      "seats_withdrawn_at_status",
      sql`(${t.status} = 'withdrawn') = (${t.withdrawnAt} IS NOT NULL)`,
    ),
  ],
);
