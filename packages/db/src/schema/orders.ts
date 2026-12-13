import { sql } from "drizzle-orm";
import {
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
import { orderLineKind, orderStatus, seatStatus } from "./enums";
import { qualifications } from "./curriculum";
import { enrolments, users } from "./people";

/**
 * Buying courses with PayFast (docs/lms/bundles-and-payments.md, ADR-024).
 * Phase 1: one paid course per order, bought by a signed-in learner for
 * themselves. The PayFast ITN (server to server) is the only proof of
 * payment; fulfilment is one transaction per order (lib/server/orders.ts).
 * No card data is ever stored: PayFast hosts the payment page.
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
    // PayFast's pf_payment_id, from the ITN that paid the order.
    payfastPaymentId: text(),
    paidAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    refundedAt: timestamp({ withTimezone: true }),
    // Why an SDP admin marked it refunded (shown on the admin order page).
    refundReason: text(),
    // The order confirmation email; a daily job retries it until it is sent.
    confirmationSentAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("orders_tenant_number_uq").on(tenantKey(t.tenantId), t.number),
    uniqueIndex("orders_payfast_payment_uq")
      .on(t.payfastPaymentId)
      .where(sql`${t.payfastPaymentId} IS NOT NULL`),
    index("orders_buyer_idx").on(t.buyerUserId),
    index("orders_status_idx").on(t.status, t.createdAt),
    check("orders_total_positive", sql`${t.totalCents} > 0`),
    check("orders_currency_zar", sql`${t.currency} = 'ZAR'`),
    check(
      "orders_paid_has_payment",
      sql`${t.status} NOT IN ('paid', 'refunded') OR (${t.paidAt} IS NOT NULL AND ${t.payfastPaymentId} IS NOT NULL)`,
    ),
    check(
      "orders_refunded_at_status",
      sql`(${t.status} = 'refunded') = (${t.refundedAt} IS NOT NULL)`,
    ),
    check(
      "orders_refund_reason_length",
      sql`${t.refundReason} IS NULL OR char_length(${t.refundReason}) BETWEEN 1 AND 500`,
    ),
  ],
);

/**
 * What an order buys. The title and price are copied when the order is
 * created, so the order (and later the receipt) stays right if the course
 * changes. Phase 2 adds bundle lines.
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
    createdAt: createdAt(),
  },
  (t) => [
    index("order_lines_order_idx").on(t.orderId),
    check("order_lines_quantity", sql`${t.quantity} BETWEEN 1 AND 100`),
    check("order_lines_unit_cents", sql`${t.unitCents} >= 0`),
    check("order_lines_title_length", sql`char_length(${t.title}) BETWEEN 1 AND 300`),
  ],
);

/**
 * One place on a course, per person, created when an order is paid. A short
 * course seat is placed at once (the holder is enrolled on the open cohort).
 * An accredited seat stays "claimed" until staff enrol the holder in a
 * cohort of that programme; a trigger on enrolments (migration 0038) then
 * marks it placed. Refunding the order withdraws the seat.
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
    userId: uuid()
      .notNull()
      .references(() => users.id),
    status: seatStatus().notNull().default("claimed"),
    enrolmentId: uuid().references(() => enrolments.id),
    placedAt: timestamp({ withTimezone: true }),
    withdrawnAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("seats_order_line_idx").on(t.orderLineId),
    index("seats_user_idx").on(t.userId),
    index("seats_waiting_idx")
      .on(t.qualificationId)
      .where(sql`${t.status} = 'claimed'`),
    check(
      "seats_placed_has_enrolment",
      sql`${t.status} <> 'placed' OR (${t.enrolmentId} IS NOT NULL AND ${t.placedAt} IS NOT NULL)`,
    ),
    check(
      "seats_withdrawn_at_status",
      sql`(${t.status} = 'withdrawn') = (${t.withdrawnAt} IS NOT NULL)`,
    ),
  ],
);
