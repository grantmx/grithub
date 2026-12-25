# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

This directory implements the co-working space booking flow rendered at `/cowork/book` (`app/(pages)/cowork/book/page.js`). See the root `CLAUDE.md` and `apps/web/CLAUDE.md` for monorepo/app-wide context.

## Two entry points, not one flow

- **`BookingWidget.jsx`** — the rate-quote form shown on the `/cowork` landing page (`app/(pages)/cowork/page.js`). It's self-contained: picks a workspace/rate from `lib/constants.js`'s `bookingSettings`, then hands off straight to a WhatsApp deep link (`wa.me/...`). It does **not** feed into the stepper below — the `<Link href="/cowork/book">` that would continue into the booking flow is commented out.
- **`index.jsx` (`Bookings`)** — the actual multi-step booking flow, mounted at `/cowork/book` inside a `StepperContextProvider` (`components/navigation/Stepper/context`).

## Steps and URLs

Four steps, decided in `index.jsx` by `resolveStep()` from the URL:

1. `WorkspaceSelect` — one card per `bookingSettings.workSpaces` entry. Shown for bare `/cowork/book`. Picking a card seeds `globalBook.data` (`seedBookingData` in `hooks/useBookingDefaults.js`) and goes to `?step=2&type=<id>&duration=<d>`.
2. `BookingDetails` — `?step=2`. Links that skip the cards use `?step=2&type=...` (widget, `/cowork`, home page). Legacy `?step=1&type=...` links are treated as step 2 and the URL is rewritten. `?step=2` with no type and no booking data falls back to step 1.
3. `CustomerDetails` — `?step=3`.
4. `PayDetails` — `?step=4` (guards on `globalBook.current === 4`).

The stepper's highlighted step comes from the resolved URL step. Submit handlers still dispatch `nextStep` into `StepperContext` (`globalBook.current`); keep those numbers in step with the URLs.

## Router hook inconsistency (pre-existing, easy to trip on)

- `BookingDetails.jsx` imports `useRouter` from **`next/navigation`** (App Router) but calls it with Pages-Router-only shapes — `router.query`, `router.asPath`, `router.push({ href, query })` — none of which exist on the App Router hook.
- `CustomerDetails.jsx` instead imports `useRouter` from **`next/router`** (Pages Router).

These two sibling step components use different, incompatible router APIs. Don't copy either pattern as "the" convention for this directory — check which hook a given file actually imports before extending it, and expect `router.query`/`router.asPath` reads in `BookingDetails.jsx` to be unreliable under the App Router.

## Payment (step 4, `PayDetails.jsx`): PayFast

`PayDetails.jsx` shows a review of the booking, then posts `globalBook.data` to `pages/api/payfast/createBookingPayment.js`. That route saves the whole booking as pending on the customer's Airtable Users record ("Pending Booking Data", `savePendingCoworkingBooking` in `services/airtable/coworkingBookings.js`, tagged with a `payment_reference`) and returns signed PayFast form fields; `PayDetails.jsx` builds a form from them and posts it to PayFast's hosted payment page (`postToPayfast`).

PayFast then sends the browser to `/cowork/book/success` (or `/cowork/book/cancel`), and, separately and server to server, calls `pages/api/payfast/itn.js`, which is the only thing that confirms payment:
- it checks the signature, source address, merchant id and PayFast's validate call (`lib/payfast.js`);
- recovers the pending booking by the booking email (`custom_str1`) and payment reference (`claimPendingCoworkingBooking`), so a newer attempt by the same email isn't lost;
- records it in Airtable, idempotently by PayFast's `pf_payment_id` (`recordCoworkingBooking`), and sends the customer a confirmation email plus a staff notification (`services/emails/sendBookingNotificationEmail.js`, to `bookingNotificationEmail` in `lib/constants.js`). If the pending booking is missing, the amount differs or Airtable fails, staff still get an email so the payment can be followed up by hand. `ResendService.send()` throws on Resend errors, so failures show up in the logs.

The success page is only a "thanks, a confirmation email follows" page: a paid booking whose ITN never arrives isn't recorded automatically (PayFast retries a few times). The amount comes from the browser's `cost` (computed in `BookingDetails.jsx`), not recomputed on the server. Env names are in the root `turbo.json` (`payfast_*`).

## Pricing config

Workspace types, rates (hourly/daily/monthly), and caps (`hours`, `people`) are hardcoded in `lib/constants.js`'s `bookingSettings` — not fetched from Sanity or any API. Current workspaces: `hot_desk`, `board_room`, `training_room`.

`BookingDetails.jsx`'s cost calculation (in a `useEffect` keyed on `globalBook?.data`) switches on workspace `id`, and its `case` labels don't fully match `bookingSettings.workSpaces` any more:

- `training_room` has hourly and daily rates in `bookingSettings.rates` but **no matching `case` in either cost-calc switch** — selecting it silently falls to `default: return`, so `total` never gets set and the Continue button (which requires `total`) stays disabled.
- The `id !== "dedicated_office"` guest-count check further down the same file is now stale — `dedicated_office` was removed from `bookingSettings.workSpaces` (and dropped from the switch) when `board_room`/`training_room` were introduced, so that comparison never matches anything.

When adding a new workspace type to `bookingSettings`, also add its `case` to *both* switches (hourly and daily) in `BookingDetails.jsx` — the config and the cost logic are maintained separately and don't validate against each other.
