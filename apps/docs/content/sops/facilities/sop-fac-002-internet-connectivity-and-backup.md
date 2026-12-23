# SOP-FAC-002: Internet Connectivity and Backup

| Field | Detail |
| --- | --- |
| **SOP code** | SOP-FAC-002 |
| **Department** | Facilities and Events |
| **Process owner** | [TBC: role, for example the Operations or Facilities Manager] |
| **Approved by** | [TBC: per the Delegation of Authority] |
| **Version** | 0.1 (DRAFT - owner to review) |
| **Review cycle** | Annually, or when the internet provider, the backup line or the hub's layout changes |
| **Related SOPs** | [SOP-TRN-006 Online Delivery Implementation](/sops/training/sop-trn-006-online-delivery-implementation), [SOP-TRN-012 Learner Support](/sops/training/sop-trn-012-learner-support), [SOP-DAT-003 LMS Data Backup and Protection](/sops/data-protection/sop-dat-003-lms-data-backup-and-protection) |
| **QCTO Form 5** | Section 4.1, row [4.1.4](https://github.com/grantmx/grithub/blob/main/docs/lms/compliance/form5-mapping.md#41-documented-process-implementation-management-and-administration-of-online-delivery) (connectivity statement), and row 4.1.5 (the internet service provider contract) |

> [!IMPORTANT]
>
> **DRAFT - owner to review.** This SOP is the connectivity statement for QCTO Form 5, row 4.1.4. Every item marked [TBC] is a fact only GRIT Hub can confirm. The process owner must complete them, and sign the statement in [section 4](#4-required-forms-records-and-evidence), before it is attached to the Form 5 readiness dashboard.

## 1. Purpose and scope

This SOP states how learners and staff get internet access at the GRIT Hub, and how that access is kept available. It is the connectivity statement QCTO asks for in Form 5, row 4.1.4: "Are computers/laptops connected to the internet? Method of connectivity and how it is guaranteed."

It covers the hub's main internet line, the backup line, power cuts, learners who use their own devices, and what happens when the internet is down during teaching or an assessment. It applies to every qualification GRIT Hub delivers on its LMS, because the hub has one connection that serves them all.

It does not cover the LMS's own backups (see [SOP-DAT-003](/sops/data-protection/sop-dat-003-lms-data-backup-and-protection)) or the internet provider's commercial terms (the contract is Form 5 row 4.1.5).

## 2. The connectivity statement

**Are the computers connected to the internet?** Yes.

**Main connection.** The hub's computers connect to the internet over a fibre line supplied by Afrihost, under a service contract that is recorded on the Form 5 readiness dashboard (row 4.1.5). [TBC: line speed, and whether computers are wired, on Wi-Fi or both]

**Backup connection.** If the fibre line fails, a backup LTE router kept at the hub provides internet. Staff switch the delivery computers over to it by hand. There is no automatic failover. [TBC: where the router is kept; the SIM or data bundle it uses, and who tops it up]

**Power cuts.** [TBC: confirm that an inverter or UPS keeps the router and the delivery computers running during short power cuts, and for roughly how long.] There is no generator.

**Learners' own devices.** Learners may also use their own devices on their own connections. Learners who cannot study online can use the hub's computers ([SOP-TRN-012](/sops/training/sop-trn-012-learner-support)). [TBC: hub access hours and how a computer is booked]

**How the LMS copes with a weak or dropped connection.** The LMS is built so that a dropped connection does not lose a learner's work:

- Each answer is saved as it is given.
- A learner who reconnects resumes where they stopped.
- Lesson content is text first, and audio and video never start by themselves.

**What is not guaranteed, stated honestly.** The switch to the backup line is manual, so an outage can interrupt a timed assessment until someone switches over. The inverter or UPS covers short power cuts only. A timed assessment interrupted this way is paused or rescheduled by the assessor (see step 5 in [section 3](#3-step-by-step-operating-procedure)).

## 3. Step-by-step operating procedure

### Part A: Keeping the connection ready

1. **Check the backup line once a term, and before each assessment day.** Confirm the LTE router is powered, has signal and has data. Connect one delivery computer to it and open the LMS. Record the check in the connectivity log. [TBC: who checks; confirm the frequency]
2. **Keep the SIM or data bundle active.** The process owner makes sure the backup line's data does not run out or expire. [TBC: who tops it up, and how the expiry date is tracked]
3. **Renew the fibre contract on time.** The Form 5 readiness dashboard warns 30 days before the contract's end date. The process owner renews it or escalates to [TBC: role].

### Part B: When the internet fails

1. **Tell the person who switches over.** Anyone who notices the outage tells [TBC: role named to do the switch-over, and a backup person]. If the outage is on the fibre line, they also report it to Afrihost. [TBC: how, and the support contact]
2. **Switch the delivery computers to the backup LTE router** and confirm the LMS loads. [TBC: the steps, for example the network name and where the password is kept; never write the password in this SOP]
3. **Tell learners and staff** that the hub is on the backup line and that some pages may load slowly. [TBC: channel]
4. **Switch back** when the fibre line is working again, and tell people.
5. **If a timed assessment was interrupted,** the assessor pauses or reschedules it and records why, following [SOP-TRN-011](/sops/training/sop-trn-011-assessment-and-moderation-in-the-lms). A learner's saved answers are kept, so they resume where they stopped.
6. **Log the outage:** date, how long, which line, and what was affected.

### Part C: When the power fails

1. **Keep the router and the delivery computers on the inverter or UPS.** [TBC: confirm which sockets are on backup power]
2. **If the power cut will outlast the backup,** tell the assessor and facilitators, and pause or reschedule any timed assessment as in Part B, step 5.

## 4. Required forms, records and evidence

| Record | Kept by | Retention |
| --- | --- | --- |
| **Signed connectivity statement** (section 2 of this SOP, signed and dated by the process owner), attached to Form 5 row 4.1.4 on the readiness dashboard | SDP admin, in the LMS (private storage) | Until replaced at the next review |
| Network diagram: main line, backup router, computers (optional but helpful; never include passwords) | [TBC: role and location] | [TBC] |
| Internet service provider contract (Form 5 row 4.1.5) | SDP admin, in the LMS (private storage) | Per the dashboard; renewed before it ends |
| Connectivity log: backup line checks and outages | [TBC: role and location] | [TBC] |

> [!WARNING]
>
> Never put account numbers, router or Wi-Fi passwords, SIM numbers or the provider contract on this public site. Attach the signed statement and the contract on the Form 5 readiness dashboard (private storage) after blacking out account numbers.

## 5. Quality checks and approval points

- Before the first cohort starts: the signed statement is attached to row 4.1.4 and the row shows Ready. Checked by the process owner.
- Before each assessment day: the backup line has been tested and the switch-over person is on site or reachable. [TBC]
- Annually: this SOP and the statement are reviewed, and the review date is recorded on the dashboard. The dashboard then warns before it lapses.
- After any outage that interrupted teaching or an assessment: the process owner reviews the log and decides whether anything must change.

## 6. Exceptions and escalation

| Situation | What to do |
| --- | --- |
| Both the fibre line and the backup line are down | Tell the assessor and facilitators straight away. Pause or reschedule timed assessments, and tell learners how they will be told when delivery resumes. [TBC: channel used when the LMS is unreachable] |
| The person who switches over is not on site | The named backup person does it. [TBC: name the backup role] |
| The backup line has no data | Top it up at once, then record why it ran out. |
| The fibre line fails repeatedly | The process owner raises it with Afrihost and reviews the contract and the backup arrangements with management. |

## 7. Related policies and regulatory requirements

- [Training (Teaching and Learning) Policy](/policies/training-teaching-and-learning-policy)
- [QCTO Quality Assurance Policies and Procedures](/policies/qcto-quality-assurance-policies)
- QCTO Form 5 (accreditation application), section 4: hybrid and blended delivery. [LMS mapping of every Form 5 row](https://github.com/grantmx/grithub/blob/main/docs/lms/compliance/form5-mapping.md)

## 8. Document control and revision history

| Version | Date | Author | Summary of change |
| --- | --- | --- | --- |
| 0.1 | 2026-12-23 | LMS project team | Initial draft (DRAFT - owner to review). Written from the Form 5 global answers (owner statement, 2026-12-22: fibre main line, backup LTE router switched over by hand) |
