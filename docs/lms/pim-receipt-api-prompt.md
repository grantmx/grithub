# Prompt: paid receipts in the Please Invoice Me integration API

For a Claude Code session in the pleaseinvoice.me repo. Phase 4 of [bundles-and-payments.md](bundles-and-payments.md) depends on it. **Done (2026-12-13):** shipped in pleaseinvoice.me; see "Receipts for one-off payers" in its `docs/INTEGRATION_API.md`.

---

Extend the external integration API (`POST /api/integrations/v1/invoices`) so another server can issue a **paid receipt to a one-off payer**. The caller is the GRIT Hub learning platform (LMS). When a learner pays for a course through PayFast (Paystack for a while in December 2026), the LMS must create a receipt in GRIT Hub's workspace and have it emailed to the payer.

Buyers exist only in the LMS. They must **not** become Client rows in this app, so the receipt carries the payer on the document itself, the way donation receipts already do. Read `docs/INTEGRATION_API.md` first.

## What exists today (check each point against the code)
- **Route:** `src/app/api/integrations/v1/invoices/route.js`, with its logic in `src/lib/integrations/createIntegrationInvoice.js`.
- **Validation:** `src/lib/helpers/validateInvoicePayload.js` holds the allow-lists (`INVOICE_PAYLOAD_FIELDS`, `INVOICE_LINE_FIELDS`, `CALLER_SUPPLIED_COMPUTED_FIELDS`). Any unknown field gets a 400.
- **Response:** built in `src/lib/integrations/buildInvoiceResponse.js`.
- **What the API can create today:**
  - only `type: invoice`;
  - only for an existing customer (`billTo.billableId` + `name`);
  - status ends up `draft` or `sent`, never paid.
- **Receipts already exist:** `InvoiceType.receipt` is in `prisma/schema.prisma`.
- **One-off payer precedent:** donation receipts have no Client row. The donor is snapshotted on the Invoice (`donorName`, `donorCompanyName`, `donorEmail`, `donorAddress`, `donorTaxNumber`), and `buildDonorClient.js` builds a virtual client for rendering and sending.
- **Paid status:** `markInvoiceAsPaid(invoiceId, paymentMethod)` in `src/services/invoices.service.js` moves an invoice from sent or overdue to paid. It needs a logged-in session. The `PaymentMethod` enum includes `online`.
- **Idempotency:** `idempotencyKey` is required and stored in `IntegrationRequest`. The same key with the same body returns the original result; a different body gives `409`.

## Build
1. **Request:** accept `"type": "receipt"` (the default stays `"invoice"`). For a receipt:
   - **Payer:** `payer: { name, email, companyName? }` instead of `billTo`. Name and a valid email are required. `billTo` together with `payer` is a 400.
   - **Payment:** `payment: { method, reference, paidAt }`.
     - `method` is a `PaymentMethod` value. The LMS sends `"online"`.
     - `reference` is the payment provider's id, a string of up to 100 characters.
     - `paidAt` is ISO 8601 and must not be in the future.
   - **Lines:** `lines` work as today, with net amounts. VAT follows the workspace's existing rules. The GRIT Hub workspace isn't VAT registered, so no VAT is added for it.
   - **Unchanged:** `period`, `currency` (`ZAR`), `poNumber`, `send`, `dryRun` and `idempotencyKey` behave as today.
2. **Storing it:** create the document as `type: receipt`, already in the **paid** state, with:
   - the payment method, reference and paid date. Add fields and a Prisma migration if the Invoice model can't hold them; reuse the `donor*` columns only if that is clean, otherwise add `payer*` columns;
   - no Client row;
   - the number from whatever sequence receipts use in the app (find it; don't invent a new prefix);
   - the issue date set to the `paidAt` date in Africa/Johannesburg.

   A receipt never gets a due date reminder, never becomes overdue and never gets payment reminders. Check `src/lib/reminders/sendDuePaymentReminders.js` and the overdue logic.
3. **Sending and showing it:**
   - With `send: true`, email the receipt to `payer.email` through the existing send pipeline. It must read as a receipt ("Paid" with the method and reference), not a request for payment.
   - The hosted page (`invoice.url`) and the PDF must show "Receipt", "Paid", the paid date and the reference.
4. **Response:** same shape as today, with `type: "receipt"`, `status: "paid"`, a `payment` object and the payer in place of the customer (`customer: null`, `payer: { name, email }`).
5. **Errors:** add clear 400 errors, in the existing style, for a missing payer or payment, a bad email, a future `paidAt`, and `payer` sent with `billTo`.
6. **Compatibility:** nothing changes for existing invoice requests. Existing tests must pass unchanged.

## Tests and docs
- **Tests:** add tests next to the existing integration tests for:
  - creating a receipt (paid, no Client row created, numbering, email sent);
  - an idempotent replay and a conflict;
  - `dryRun`;
  - every validation error;
  - a receipt never getting reminders;
  - the hosted page and PDF showing Paid.
- **Docs:** update `docs/INTEGRATION_API.md` with a "Receipts for one-off payers" section, a curl example and the new error codes.
- **Verify:** run the test suite and the linter before you finish.

## Example request
```json
{
  "idempotencyKey": "lms-order-6f1c2a9e",
  "type": "receipt",
  "send": true,
  "period": { "month": "2026-12", "timezone": "Africa/Johannesburg" },
  "currency": "ZAR",
  "payer": { "name": "Thandi Example", "email": "thandi@example.com" },
  "payment": { "method": "online", "reference": "PF-1234567", "paidAt": "2026-12-13T10:15:00+02:00" },
  "lines": [
    { "description": "AI Prompt Engineering Basics (short course)", "quantity": 1, "unitNet": 450.00 },
    { "description": "JavaScript Programmer (QCTO skills programme), seat for Sipho Example", "quantity": 1, "unitNet": 18000.00 }
  ]
}
```

Don't print or commit any secrets. If a decision isn't covered here (for example, whether receipts have their own number sequence), follow what the app already does for receipts made in the UI, and list what you chose in your summary.
