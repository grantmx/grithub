# Bundles and payments (plan)

> Status: **approved; all four phases built** (2026-12-13). The decisions come from the design-gate answers of 2026-12-13 (design.md §14) and are recorded as ADR-024 (Accepted) in decisions.md.
>
> **2026-12-24: PayFast replaces Paystack.** GRIT Hub cancelled its Paystack account, so payments go through **PayFast** (hosted payment page, signed form post, ITN) again, as in the original build of 2026-12-13. Everything else in this plan stands. See "PayFast switch (2026-12-24)" below. The sections about Paystack (2026-12-14 to 2026-12-24) are kept as history.

## What we are building

1. **Buying courses.** Learners can pay for a paid course with **PayFast** (Paystack from 2026-12-14 to 2026-12-24). Today a paid course only shows "Enrolment opens soon" and "I'm interested".
2. **Bundles.** A bundle is a named set of courses bought together in one payment. It can hold short courses and accredited programmes.
3. **Buying for others.** A buyer can pay for seats for other people, for example an employer buying for three staff. Each person gets an email to claim their seat.
4. **Receipts.** After payment, the LMS emails an order confirmation. **Please Invoice Me** (PIM) issues GRIT Hub's receipt.

## Decisions (design gate, 2026-12-13)

| Topic | Decision |
|---|---|
| Payment provider | **PayFast**, hosted checkout (signed form post, ITN), as first decided 2026-12-13. ~~Paystack Checkout~~ was used 2026-12-14 to 2026-12-24, then the Paystack account was cancelled. Build and test in the PayFast **sandbox**. Purchases stay off in production until the four `PAYFAST_*` values are set in Vercel with `PAYFAST_MODE=live`. |
| Single courses | Same checkout as bundles. Paid short courses get **Buy · R450**; paid accredited programmes get **Buy · R18 000** (a paid seat, see below). |
| What a bundle holds | Short courses **and** accredited programmes. |
| Bundle price | The **sum of its courses' listed prices**, with no discount. If an accredited course has a price note ("From R18 000"), the bundle uses the listed amount and repeats the note on the bundle page. A course with no price can't be added to a bundle. A free short course adds R0. |
| Where bundles show | Bundle cards at the top of **Browse courses**, and a landing page for each bundle at `/learn/bundles/<id>` (was `/bundles/<id>` until 2026-12-15) with its courses, total and a **Buy** button. Each included course's page says "Also in the <bundle> bundle". |
| Who sets up bundles | SDP admins, on a **Bundles** tab in Admin → Courses: name, short description, cover image (same rules as courses), the courses, then publish or unpublish. |
| Who can buy | A signed-in account (sign up first if needed). The buyer can buy **for themselves and/or for other people**. |
| Accredited programmes | Payment buys a **paid seat**. It is not an enrolment, because staff still collect the QCTO learner details and place the learner in a cohort. The learner sees "Paid — we'll be in touch to complete your registration" on Learn. SDP admins get a **Paid seats** list to work through. |
| VAT | GRIT Hub isn't VAT registered, so prices are totals and receipts show no VAT. |
| Customers | Buyers and their accounts live **only in the LMS**. PIM doesn't hold a customer record for each buyer; it only issues GRIT Hub's documents. |
| Receipt | The LMS emails an order confirmation. PIM issues a **receipt**: a paid document, not an unpaid invoice. |
| Refunds | An SDP admin refunds in the PayFast dashboard, then marks the order **Refunded** in the LMS. That withdraws the enrolments and seats the order created, and is audited. |

## Flow

```
Buyer: course or bundle page → Buy → (who is it for? me / others)
  → LMS creates an order (status pending)
  → /orders/<id>/pay: a signed form (built from the order as stored) posts
    itself to PayFast → buyer pays on PayFast's hosted page
  → PayFast → POST /api/payfast/itn (server to server, payment_status COMPLETE)
        check: MD5 signature with the passphrase, PayFast's source addresses,
               merchant id, amount = order total, then PayFast's validate call
        → order paid (once only; repeated ITNs are ignored)
        → fulfil: short courses → enrol now; accredited → paid seat;
                  seats for others → claim emails
        → order confirmation email → PIM receipt (retried until it succeeds)
  → PayFast sends the buyer back to /orders/<id> (return_url), which shows the live status
```

The **ITN, confirmed by PayFast's validate call, is the only signal that payment happened**. The return URL never marks an order paid. All fulfilment happens in one database transaction, keyed on the order, so a repeated ITN can't enrol anyone twice.

## Data model (new tables, all with `tenant_id`)

- `bundles`: id, title, summary, cover (same fields as courses), status (draft/active/archived). No slug: the page is `/bundles/<id>`.
- `bundle_courses`: bundle_id, qualification_id, sort_order. Unique on (bundle, course).
- `orders`: id, buyer_user_id, status (`pending` · `paid` · `failed` · `cancelled` · `refunded`), total_cents, currency `ZAR`, payfast_payment_id (paystack_reference for orders paid 2026-12-14 to 2026-12-24), paid_at, refunded_at, receipt (PIM id, number and url, delivery status), created_at.
- `order_lines`: order_id, kind (`course` | `bundle`), qualification_id, quantity, unit_cents, and a title snapshot, so the receipt stays correct if prices change later. A bundle is bought as **one line per course**, each with kind `bundle`, the bundle_id and a copy of the bundle's title, so fulfilment and refunds work the same as for single courses.
- `seats`: order_line_id, qualification_id, the holder (user_id, or an invite email before it is claimed), status (`unclaimed` · `claimed` · `placed` · `withdrawn`), and enrolment_id once placed. A seat for an accredited programme stays `claimed` until staff place it in a cohort.
- `seat_invites`: seat_id, a hashed one-time token, email, expires_at, claimed_at.

Prices are copied onto `order_lines` when the order is created. Totals are always computed on the server and are never accepted from the browser.

## Buying for others

- **Who it's for:** at checkout the buyer chooses "Me" and/or adds people (name and email). Quantity per course = the number of people.
- **Claiming a seat:** after payment, each person gets an email with a one-time link (valid 30 days, can be resent from the buyer's order page).
  - Opening the link asks them to sign in or sign up with that email, then claims the seat.
  - A short course is then enrolled straight away.
  - An accredited programme becomes a paid seat that staff complete.
- **Buyer's view:** the buyer's order page lists each seat and whether it has been claimed.
- **Changing who gets a seat:** the buyer can reassign an unclaimed seat. A claimed seat can only be moved by an SDP admin.

## Please Invoice Me

PIM's integration API (`POST /api/integrations/v1/invoices`, bearer key, required idempotency key) can create and email invoices. For this plan it has three gaps:

1. **Only invoices, never receipts.** PIM already has receipts (`InvoiceType.receipt`), but the API only creates `invoice`.
2. **The billed party must be an existing PIM customer** (`billTo.billableId`). The donation receipt already shows how to keep a one-off payer on the document itself, with no customer row (`donorName`, `donorEmail`).
3. **API invoices are never paid.**

**Proposed PIM change** (in the pleaseinvoice.me repo, phase 4):
- `POST /invoices` accepts `"type": "receipt"`, together with a one-off **payer** (`{ name, email, companyName? }`) instead of `billTo`.
- The receipt is created as paid, with `paymentMethod: "online"` and a payment reference (PayFast's payment id; the Paystack reference for orders paid 2026-12-14 to 2026-12-24), and emailed to the payer.
- Numbering follows the receipt sequence.
- The idempotency key is the LMS order id.

The prompt for making this change in the PIM repo is [pim-receipt-api-prompt.md](pim-receipt-api-prompt.md). The LMS stores the returned number and URL on the order and shows "View receipt" to the buyer. Until this PIM change ships, the LMS sends its own order confirmation and the receipt step waits (a retry job picks it up later).

## Phases (each one tested and shippable)

1. **Paying for single courses** (PayFast; Paystack 2026-12-14 to 2026-12-24; PayFast again from 2026-12-24). _Built 2026-12-13 (see "Phase 1 as built" below)._
   - Build: orders, order lines, sandbox checkout, the ITN route with full validation, fulfilment for oneself (enrol in a short course, paid seat for an accredited programme), the order page, the confirmation email, the Paid seats list, and refunds marked by an admin.
   - Env vars: `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE`, `PAYFAST_MODE` (`sandbox` | `live`).
2. **Bundles.** _Built 2026-12-13 (see "Phase 2 as built" below)._ Admin Bundles tab, bundle cards on Browse, `/bundles/<id>`, bundle order lines, and "Also in" on course pages.
3. **Buying for others.** _Built 2026-12-13 (see "Phase 3 as built" below)._ Seats, invites, claim links, and seat status on the buyer's order page.
4. **PIM receipts.** _Built 2026-12-13 (see "Phase 4 as built" below)._ The PIM API change (in its repo), then the LMS call with retries.
   - Env vars: `PIM_URL`, `PIM_API_KEY`.

## Rules this has to follow

- **Access control:** every new route gets a rule in `lib/access.ts` and a row in `test/access.test.ts`.
  - The ITN route is public but checked by signature, source, merchant, amount and PayFast's validate call.
  - Order pages are for the buyer and SDP admins only.
- **Payment data:** no card data ever reaches the LMS; PayFast hosts the payment page. Only the buyer's email, the amount, the reference and the item name go to PayFast.
- **Logging:** audits hold ids, amounts and counts only, never names or emails.
- **Configuration:** the new env vars are registered by name in `apps/lms/turbo.json` and `.env.example`.
- **Tenancy:** every new table has `tenant_id`. Prices and the GRIT Hub business details come from one place (tenant constants or settings).
- **Form 5:** paid seats don't change QCTO enrolment rules (staff still enrol learners in accredited programmes), so no Form 5 row moves. form5-mapping.md says so.

## Phase 1 as built (2026-12-13)

_History: built on PayFast, replaced by Paystack on 2026-12-14 and moved back to PayFast on 2026-12-24 (see the two switch sections at the end). Order numbers, fulfilment, the order page, cancelling, the daily job, Admin → Orders and refunds work as described._

Screen decisions are in design.md §14 (rows "Payments (phase 1)").

- **Buy** is on the course page only. A paid short course shows **Buy · R450**, then a smaller I'm interested. A priced accredited programme shows I'm interested, then a smaller **Buy · R18 000**. Buy goes straight to PayFast via `/orders/<id>/pay`, a signed form that posts itself. Pressing Buy again reuses the buyer's pending order for that course.
- **Order numbers** are `GRIT-1001` and up (`ORG.orderPrefix` in `lib/tenant.ts`), and are sent to PayFast as `m_payment_id`.
- **ITN** (`/api/payfast/itn`, public) checks, in order:
  1. the signature (the passphrase is required);
  2. the source address (PayFast's published ranges, or the current addresses of its hosts);
  3. `merchant_id`;
  4. the order reference;
  5. `amount_gross` against the stored total;
  6. PayFast's validate call.
  Rejections answer 400 and are audited with a reason code only. A failed validate call answers 500, so PayFast retries.
- **Fulfilment** is one transaction: the order is marked `paid` only if it is still pending, failed or cancelled, and a late payment is accepted.
  - Every unit creates a **seat**.
  - A short course enrols the buyer on its open cohort, re-activating a withdrawn enrolment so progress is kept. Without an open cohort, the seat waits for staff.
  - An accredited programme leaves the seat `claimed`. When staff enrol the holder in any cohort of that programme, a trigger on `enrolments` marks the seat `placed`.
- **Return and cancel:** `/orders/<id>` shows the status and refreshes every 3 s for up to 2 minutes. `/orders/<id>/cancel` is PayFast's cancel URL and cancels a pending order.
- **Daily job** (`/api/cron/orders`, 02:00 UTC): cancels orders still pending after 24 hours, and retries confirmation emails that weren't sent.
- **Admin → Orders** (SDP admins): **Paid seats waiting**, all orders with a status filter, and an order page with **Mark refunded**. Mark refunded applies to the whole order and needs a reason. It withdraws the order's seats and their enrolments.
- **Learn** shows "Paid — we'll be in touch to complete your registration" for a seat that is waiting, and "Refunded" for a month after a refund. **Profile → Orders** lists the buyer's orders.
- **Switching it on:** set `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE` and `PAYFAST_MODE`. Until all four are set, nothing changes for learners. In production only `live` switches purchases on. PayFast must be able to reach `<NEXT_PUBLIC_APP_URL>/api/payfast/itn`, so sandbox testing needs a deployed preview or a tunnel, not plain localhost.

## Phase 2 as built (2026-12-13)

Screen decisions are in design.md §14 (rows "Bundles (phase 2)" and "Admin → Courses: Bundles tab").

- **Data** (migration 0039): `bundles`, `bundle_courses` (sort order = the edit page's list order), `order_lines.bundle_id` and `bundle_title`, and `order_line_kind` gains `bundle`.
- **Rules** (`lib/bundleOffer.ts`):
  - A course can be in a bundle when it is published and priced. Free short courses add R0; unpriced accredited programmes can't be bundled.
  - The price is the sum of the courses on sale, with no discount.
  - A course that stops being sellable drops out ("sell what's left").
  - A bundle is on sale when it is published with at least 2 courses on sale. Below that it is hidden, and admins see a warning.
- **Buying** (`startBundleOrder` in `lib/server/bundles.ts`):
  - The buyer pays only for the courses they don't have yet. Owning a course means an active or completed enrolment, or a paid seat waiting for staff.
  - Owning every course: no Buy.
  - If only free courses are left, the buyer is sent to enrol on them from their course pages.
- **Screens:**
  - Bundle cards at the top of Browse, on "All" with no search.
  - `/bundles/<id>` (public) and `/bundles/<id>/cover`.
  - "Also in the … bundle" in the course page's buy panel.
  - Admin → Courses → **Bundles** tab (SDP admins): list, New bundle, Edit (checkbox list with a running total), Publish / Unpublish. Saves go to `/api/admin/bundle`.
- Bundles show to learners only while purchases are on.

## Phase 3 as built (2026-12-13)

Screen decisions are in design.md §14 (rows "Buying for others (phase 3)"). Buy now always opens the Who page; this replaces phase 1's "straight to PayFast".

- **Data** (migration 0040, expand only):
  - `order_recipients`: the people a buyer bought for (name, email, the SHA-256 of their claim link, when it expires and was sent, when and by whom it was claimed, `replaced_at`, and the admin's `move_reason`). Never deleted.
  - `seats.user_id` is now nullable and `seats.recipient_id` is new. A place bought for someone is `unclaimed` with no holder until they claim it (check `seats_holder`).
  - `order_lines.buyer_included`: whether one of the line's places is the buyer's. The rest of the quantity is one place per recipient.
- **Rules** (`lib/checkout.ts`, pure):
  - 1 to 20 places per order, each a name and a different, valid email.
  - A row with the buyer's own email is the buyer. The buyer pays only for courses they don't have; everyone else pays full price for every course.
  - One order line per course; quantity = the buyer (if included) + the others.
- **Buying** (`lib/server/checkout.ts`, `startCourseOrder` / `startBundleOrder` with `people`):
  - The server checks the rows again.
  - An identical pending order (same lines, same people) is reused.
  - A buyer who already has the course can't put themselves on a course order.
- **Fulfilment** (`fulfilOrder`): the buyer's place is claimed and enrolled as before. Each other person gets an unclaimed place on every line, then one claim email (`lib/server/claims.ts`), sent after the transaction. The daily job retries emails that failed.
- **Claiming** (`lib/server/claims.ts`):
  - `/claim/<token>` is public. Only the token's SHA-256 is stored; a link works for 30 days, and nothing is sent when it expires.
  - Signed out: sign in (a passkey returns to the link) or sign up.
  - Signed in with the invited email: claimed at once, then `/claimed/<id>`.
  - Another email: the page names the masked invited email and offers Sign out.
  - Home and Learn show **"<buyer> bought you a place on <course>"** with Claim my place for every waiting place matched by the account's email.
  - A course the person already has stays unclaimed and goes back to the buyer ("Already had it").
- **Buyer's order page:** a "Who it's for" list with each person's places (Waiting to be claimed, Link expired, Claimed, Already had it, Withdrawn).
  - **Resend email** issues a fresh link (the old one stops), at most once a minute.
  - **Give to someone else** moves the unclaimed places to a new person and emails them. The old link stops at once; the old person isn't emailed.
- **Admin → Orders → order:** Move a claimed place (new name, email, reason). The holder's enrolment from it is withdrawn (progress kept), the place becomes unclaimed, and the new person gets a claim email. Audited as `admin.order.place_moved`; the reason shows only to admins.
- **Refunds** withdraw unclaimed places too, so their links stop working.
- **Owners can buy for others:** a learner who already has the course or bundle sees a small **Buy for others** link (the Who page then starts with an empty first row).
- **Audits** (ids and counts only): `order.place.claimed`, `order.place.resent`, `order.place.reassigned` and `admin.order.place_moved`.

## Phase 4 as built (2026-12-13)

Screen decisions are in design.md §14 (rows "Receipts (phase 4)"). PIM's side shipped in the pleaseinvoice.me repo ("Receipts for one-off payers" in its `docs/INTEGRATION_API.md`).

- **Data** (migration 0041, expand only): on `orders`, the optional `receipt_company` (from the Who page) and the receipt's PIM id, number, URL (https only) and issue time, plus attempts, last attempt and a short error code. The orders guard now also fixes the company, and fixes the receipt once issued.
- **Env:** `PIM_URL` and `PIM_API_KEY` (turbo.json, .env.example). Without them nothing is called and paid orders wait, marked "PIM isn't set up".
- **Request** (`lib/pim.ts`): `type: "receipt"`, `send: false`, the buyer as a one-off payer (name, email, optional company), `payment: { method: "online", reference: <PayFast payment id>, paidAt }`, one line per order line. Each line reads "<course> (short course)" or "(accredited programme, paid seat)", plus ", <bundle> bundle" if bought in one; quantity = places, no people's names. The idempotency key is `lms-order-<order id>`.
- **When** (`lib/server/receipts.ts`):
  - Right after the ITN fulfils the order and before the confirmation email, which then carries **View your receipt (INV-…)**.
  - If PIM is down, the confirmation goes without the link.
  - The daily job (`/api/cron/orders`, 25 per run) issues missing receipts, including for orders paid before phase 4, and never emails anyone.
  - **Try again** on the admin order page.
  - A 409 conflict (details changed since the first try) fetches the original receipt by its key. Errors are stored as codes; PIM's warnings are logged as codes only.
- **Screens:**
  - Buyer: **View receipt** on the paid order page and "Receipt INV-…" in Profile → Orders. Both open PIM's hosted receipt in a new tab.
  - Admin → Orders: a **Receipts not issued** panel.
  - Admin order page: the receipt, or "Not issued yet: <reason>" with Try again, plus the company.
  - Mark refunded: "Also cancel receipt INV-… in Please Invoice Me". A refunded order keeps its receipt number.
- **Audits:** `order.receipt.issued` (receipt number), `order.receipt.failed` (code) and `admin.order.receipt_retried`.

## Paystack switch (2026-12-14)

_Superseded on 2026-12-24 (next section); kept as history._ PayFast was the wrong provider: GRIT Hub uses **Paystack**, with **Paystack Checkout** (its hosted payment page). The rest of ADR-024 is unchanged.

- **Checkout** (`lib/paystack.ts`, `startPayment` in `lib/server/orders.ts`): `/orders/<id>/pay` calls `POST /transaction/initialize` with the buyer's email, the order total in cents (ZAR), a payment reference, `callback_url` = `/orders/<id>` and `metadata.cancel_action` = `/orders/<id>/cancel`, plus the order id and item names. The page then sends the browser to the returned `authorization_url` ("Taking you to Paystack…", with **Continue to Paystack** as a link if it doesn't move). If Paystack can't be reached the page says so, with Try again; nothing is charged.
- **References:** Paystack refuses a reference it has seen, so each trip to Paystack gets `GRIT-1001-<10 hex>`. The order number is read back from it. The reference that paid is stored in `orders.paystack_reference` and shown as **Payment reference** on the buyer's and admin's order pages and sent to PIM as the receipt's payment reference.
- **Webhook** (`/api/paystack/webhook`, public; `handlePaystackWebhook`) checks, in order:
  1. the `x-paystack-signature` header (HMAC-SHA512 of the raw body with the secret key);
  2. the source address (Paystack's published webhook IPs);
  3. the event: only `charge.success` does anything, others answer 200 and are ignored;
  4. the reference starts with the order prefix (`GRIT-`); any other reference is the website's co-working bookings on the same Paystack account (apps/web's `grithub-bookings` Payment Page) and is answered 200 and ignored, so Paystack doesn't retry it. A `GRIT-` reference must then name one of our orders;
  5. Paystack's `GET /transaction/verify/<reference>`: status `success`, amount = the stored total, currency ZAR.
  Rejections answer 400 and are audited as `order.payment.rejected` with a reason code. A failed verify call answers 500, so Paystack retries. A second, different payment for a paid order is audited as `order.payment.repeat` for staff to refund.
- **Failed or abandoned payments:** Paystack sends no webhook for them. The order stays pending until the buyer presses Cancel on Paystack's page (the cancel action) or the daily job cancels it after 24 hours. The `failed` order status is no longer set.
- **Data** (migration 0042, expand only): `orders.paystack_reference` (unique when set, fixed once set by the orders guard). A paid order needs it or the old `payfast_payment_id`. **Contract later:** once this version is live everywhere, a migration drops `payfast_payment_id` and its index and tightens `orders_paid_has_payment` to the Paystack reference.
- **Env:** `PAYSTACK_SECRET_KEY` only (turbo.json, .env.example). `sk_test_…` = test mode; in production only `sk_live_…` switches purchases on. The public key isn't needed (no inline popup).
- **Paystack dashboard:** set the webhook URL (Settings → API Keys & Webhooks) to `<NEXT_PUBLIC_APP_URL>/api/paystack/webhook`, for test and for live. Paystack holds **one webhook URL per mode**, so test mode can only point at one deployment (a fixed preview URL or a tunnel), not every preview.
- **CSP:** `form-action` is back to `'self'`: the browser reaches Paystack by redirect, not a form post.

## PayFast switch (2026-12-24)

GRIT Hub cancelled its Paystack account, so the LMS pays through **PayFast** again. The rest of ADR-024 is unchanged. The build of 2026-12-13 was restored and brought up to date; no database migration was needed.

- **Checkout** (`lib/payfast.ts`, `checkoutForm` in `lib/server/orders.ts`): `/orders/<id>/pay` builds a signed form from the order as stored (amount and email never come from the browser) and `components/orders/PayfastRedirect.tsx` posts it to PayFast's process URL (sandbox or live by `PAYFAST_MODE`). `return_url` = `/orders/<id>`, `cancel_url` = `/orders/<id>/cancel`, `notify_url` = `/api/payfast/itn`. The payment reference is `m_payment_id` = the order number (`GRIT-1001`).
- **ITN** (`/api/payfast/itn`, public; `handleItn`) checks, in order: the MD5 signature (with the required passphrase), PayFast's published source ranges and hosts, the merchant id, the order named by `m_payment_id`, `amount_gross` = the stored total, a sane `pf_payment_id`, then PayFast's `query/validate` call. `COMPLETE` fulfils the order once; `FAILED` and `CANCELLED` mark a pending order (a late payment on a cancelled or failed order is still accepted). Rejections answer 400 and are audited as `order.itn.rejected` with a reason code. A failed validate call answers 500, so PayFast retries. A second, different payment for a paid order is audited as `order.itn.repeat_payment` for staff to refund.
- **Data:** `orders.payfast_payment_id` is written again. `orders.paystack_reference` stays as the record of orders paid with Paystack (2026-12-14 to 2026-12-24); nothing writes it any more, the orders guard still fixes it once set, and the order pages, admin pages and PIM receipts show whichever of the two is set as **Payment reference**. Its removal is a later contract migration, not before every deployed version has stopped reading it.
- **Env:** `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE`, `PAYFAST_MODE` (turbo.json, .env.example); `PAYSTACK_SECRET_KEY` is gone. In production only `live` switches purchases on. **Before deploying:** add the four PayFast values in Vercel. The passphrase must match the one saved in the PayFast merchant settings. No ITN URL is set in the PayFast dashboard: it is sent with each payment.
- **CSP:** `form-action` allows PayFast's domains again, because the browser posts a form to PayFast.
- **Failed or abandoned payments:** PayFast sends an ITN for failed and cancelled payments, so the `failed` order status is set again; an abandoned order is still cancelled by the daily job after 24 hours.
- **Refunds:** done in the PayFast dashboard, then marked in the LMS. Orders paid with Paystack can no longer be refunded from a dashboard (the account is closed): refund them by hand, then mark them refunded here the same way.

## Still open

- **Paid accredited seat:** how quickly staff contact the learner (staff guidance, not software).

Decided 2026-12-13: unpaid orders are cancelled after **24 hours**. A seat that can't be placed is **refunded** by staff; the learner sees "Refunded" on Learn for one month.
