# Form 5 global answers (owner decision, 2026-12-21)

GRIT Hub owns and built GRIT Hub Learning, so a set of Form 5 section 4 items has **one answer for every course**. They are recorded once, on the Form 5 readiness dashboard (Admin → Form 5 readiness), and show on every accredited course's dashboard. This page holds the agreed wording and the few facts still to fill in.

**This repository is public.** Record references only (title, issuer, where the document is kept, valid-until date). Never contract numbers, account numbers, invoices or licence keys.

How to read the table in each section: **Dashboard fields** are what the SDP admin types into the row's "Record the document" form (title, issuer, where it is kept, valid until, notes). Anything marked **FILL IN** is a fact only GRIT Hub holds.

## What is global and what is not

| Row                       | Global?                         | Why                                                                                                                                                                    |
| ------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4.1.1 OS licence          | Yes                             | One set of hub computers for every course.                                                                                                                             |
| 4.1.2 LMS name            | Yes (already automatic)         | Always Ready.                                                                                                                                                          |
| 4.1.3 LMS licence         | Yes                             | Ownership, hosting and capacity are the same for every course.                                                                                                         |
| 4.1.4 Connectivity        | Yes                             | One hub connection.                                                                                                                                                    |
| 4.1.5 ISP contract        | Yes                             | One contract.                                                                                                                                                          |
| 4.1.6 Backup and restore  | Yes                             | The nightly backup covers the whole database; one restore-test log covers all courses.                                                                                 |
| 4.2.9 Zoom licence        | Yes                             | One subscription.                                                                                                                                                      |
| 4.4.1 to 4.4.3 Workplace  | Yes (changed in code 2026-12-21)| No GRIT Hub programme has a Workplace module. Not applicable for every course without a per-course reference. A curriculum reference per course stays available as optional extra evidence. |
| 4.2.2, 4.3.2 Learner guide| No                              | One PDF per qualification, because it must match that qualification's curriculum.                                                                                      |
| 4.2.3 to 4.2.8, 4.2.10, 4.2.11, 4.3.x | No (live data)     | Computed from what a cohort has actually done (moderation records, announcements, tickets, schedules). They turn Ready when a cohort of that course has done the work. |

## 4.1.1 Operating system licence

**Answer (Yes):** The computers GRIT Hub provides for delivery run Windows and macOS under valid licences. Windows machines use licensed Windows (OEM or volume); macOS machines carry the licence bundled with the Apple hardware. GRIT Hub Learning is browser-based and runs in any current browser, so a learner using their own laptop or phone needs no licence from GRIT Hub.

| Dashboard field | Value                                                                                           |
| --------------- | ----------------------------------------------------------------------------------------------- |
| Title           | Operating system licences: hub computers (Windows and macOS)                                    |
| Issuer          | Microsoft (Windows) and Apple (macOS, bundled with hardware)                                    |
| Where kept      | **FILL IN:** the asset register or invoice folder (a location, not a file)                      |
| Valid until     | Leave blank if the licences are perpetual (OEM). Fill in only for subscription or volume terms. |
| Notes           | Hub machines only; learners' own devices need no GRIT Hub licence.                              |

## 4.1.3 LMS licence and learner capacity

**Answer (Yes):** GRIT Hub Learning was designed and built in-house and is owned by GRIT Hub. No third-party LMS product is used, so no vendor licence applies. The evidence is: (1) the ownership statement in [dossier 02 §1](../dossier/02-ownership-and-third-party-services.md); (2) the paid hosting subscriptions listed in that dossier (§2); and (3) the capacity statement from the load test in [dossier 03](../dossier/03-capacity-and-load-test.md). The dashboard shows the live count of active learners and cohorts.

| Dashboard field | Value                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| Title           | GRIT Hub Learning: ownership statement, hosting subscriptions and capacity statement                        |
| Issuer          | GRIT Hub (owner); Vercel and the database host (hosting)                                                    |
| Where kept      | **FILL IN:** compliance folder holding the signed ownership statement and subscription invoices             |
| Valid until     | The earliest renewal date among the hosting subscriptions (**FILL IN**), so the dashboard warns before it lapses |
| Notes           | Self-built, no vendor licence. Capacity figures come from the k6 load test (see below).                     |

**Still open for 4.1.3:**

1. Run the k6 load test on staging and fill in the report in dossier 03 (T-15). Until then the capacity statement has no figures.
2. Ask the quality partner or QCTO whether an ownership statement plus hosting and capacity evidence is acceptable for a self-built LMS (T-21). Record their answer here.
3. Fill in the plan, region and provider for Vercel, the database, both Blob stores, Mux and Resend (T-03, T-04, T-05). These are decisions only GRIT Hub can make.

## 4.1.4 Connectivity: how it is provided and guaranteed

**Answer (Yes):** The hub's computers are connected to the internet by a fibre line. Learners may also use their own devices on their own connections. Power cuts are covered by an inverter or UPS that keeps the router and the delivery computers running. The LMS is built to cope with dropped connections: each answer is saved as it is given, a learner resumes where they stopped after reconnecting, lesson content is text-first, and audio and video never start by themselves.

| Dashboard field | Value                                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| Title           | Hub internet connectivity and backup-power statement                                                   |
| Issuer          | GRIT Hub                                                                                               |
| Where kept      | **FILL IN:** where the signed statement and network diagram are filed                                  |
| Valid until     | Review date, for example 12 months from signing (**FILL IN**)                                          |
| Notes           | Fibre main line; inverter/UPS for power cuts. No backup internet line yet (see gap below).             |

**Honest gap to close:** there is no backup internet line (for example an LTE or 5G router) if the fibre fails, and no generator. An evaluator may ask. Either buy a failover router and update the statement, or leave the statement as it is: it says only what is in place.

## 4.1.5 Internet service provider contract

**Answer (Yes):** GRIT Hub has a contract with its fibre internet service provider, Afrihost.

| Dashboard field | Value                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------ |
| Title           | Fibre internet service agreement                                                           |
| Issuer          | Afrihost                                                                                   |
| Where kept      | **FILL IN:** where the contract is filed (never the contract number)                       |
| Valid until     | **FILL IN:** the contract end date, so the dashboard warns 30 days before it                |
| Notes           | Month-to-month contracts: use the next renewal date.                                       |

## 4.1.6 Backup, restore and data protection

**Answer (Yes), already live:** the LMS runs its own nightly encrypted backup (every table, AES-256-GCM, a separate private store, the last 7 kept) on top of the database host's own backups, and a tested restore procedure. See [dossier 06](../dossier/06-backup-and-restore.md) and [05](../dossier/05-security-controls.md).

The row is Ready only when the last backup is within **7 days** and the last restore test within **90 days**. The technical custodian (see below) checks it weekly and logs the restore test on the dashboard.

**Actions for the custodian (cannot be done from code):**

1. Confirm the separate backup store exists and `BACKUP_BLOB_READ_WRITE_TOKEN` is set in Vercel (T-12). Until it is, every nightly backup is logged as failed.
2. Confirm the nightly job has produced a successful backup in the last 7 days (the dashboard row shows the date).
3. Run the first restore test on a real backup using `yarn workspace lms backup:restore`, following [dossier 06](../dossier/06-backup-and-restore.md), and log it on the dashboard (Admin → Form 5 readiness → Log a restore test). Repeat at least every 90 days.
4. Production database: switch to the least-privilege role (T-13) and agree the recovery-time target (T-28).
5. Key custody: make sure two roles hold offline copies of the encryption keys (T-11).

## 4.2.9 Zoom licence

**Answer (Yes):** GRIT Hub holds a paid Zoom Pro subscription. It supports cloud recording and sessions of any length. The LMS stores only Zoom links, so it needs no Zoom licence of its own.

| Dashboard field | Value                                                                              |
| --------------- | ---------------------------------------------------------------------------------- |
| Title           | Zoom Pro subscription (live sessions and recordings)                               |
| Issuer          | Zoom                                                                               |
| Where kept      | **FILL IN:** where the invoice or subscription page is filed                       |
| Valid until     | **FILL IN:** the renewal date                                                      |
| Notes           | One licensed host. If several facilitators will host at once, buy more host seats. |

## 4.4.1 to 4.4.3 Workplace Module

**Answer (Not applicable), global:** "All GRIT Hub programmes on this LMS consist of Knowledge and Practical modules only; none has a Workplace module, logbook or mentor sign-off." This is the same statement for every accredited course. The dashboard shows it automatically (`WORKPLACE_NOT_APPLICABLE_STATEMENT` in `apps/lms/lib/form5.ts`).

Before 2026-12-21 each course needed a curriculum page reference to turn these rows green. That is now optional: record it on a course's dashboard only if an evaluator wants the curriculum page cited. If GRIT Hub ever adds a qualification that does have a Workplace module, this statement must be changed in code and the new qualification handled separately.

## Roles (T-01)

GRIT Hub's LMS developer currently holds both roles:

- **System owner (accountable for the LMS):** sign the dossier, accept risks, approve changes to ownership statements.
- **Technical custodian:** deployments, encryption keys, nightly-backup checks, restore tests every 90 days.

Holding both roles in one person is a single point of failure for key custody and restore tests. Name a deputy (a role, not a name, in this repository) before the first real cohort.

## Checklist: to get every global row off "manual document needed"

| Row   | Needs from GRIT Hub                                                                     |
| ----- | --------------------------------------------------------------------------------------- |
| 4.1.1 | Where the Windows/macOS licence proof is filed.                                         |
| 4.1.3 | Ownership statement signed; hosting renewal date; ideally the load-test figures.        |
| 4.1.4 | Sign the connectivity statement; where it is filed; a review date.                      |
| 4.1.5 | Where the Afrihost contract is filed and its end date.                                  |
| 4.2.9 | Where the Zoom invoice is filed; renewal date.                                          |
| 4.1.6 | Backup store and token confirmed; first restore test logged.                            |
