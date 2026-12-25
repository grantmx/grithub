import Airtable from "@/services/airtable/airtable.service";
import { bookingSettings } from "@/lib/constants";

const baseId = process.env.airTable_coworking_base_id;

const TABLES = {
    bookings: "tblWRwCc8Hf9VFBAn",
    users: "tblDZ2X8Xi6AkCINy",
    payments: "tbl2YtSb0A0zDZW6i"
};


function escapeFormulaValue(value){
    return String(value).replace(/"/g, '\\"');
}


// Airtable.create() reports failures as { result: "error", msg } instead of throwing.
function assertCreated(record, what){
    if( !record?.id ){
        throw new Error(`Airtable failed to create ${what}: ${record?.msg ?? record?.error?.message ?? "unknown error"}`);
    }

    return record;
}


function addHoursToTime(time, hours){
    if( !time || !hours ) return undefined;

    const [ h, m ] = time.split(":").map(Number);
    const totalMinutes = (h * 60 + m) + (hours * 60);
    const endH = Math.floor(totalMinutes / 60) % 24;
    const endM = totalMinutes % 60;

    return `${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`;
}


function buildNotes(metadata, dayIndex, totalDays){
    const notes = [];

    if( metadata.workspace_id === "hot_desk" || metadata.workspace_id === "sandbox_lounge" ){
        notes.push(`Guests: ${metadata.guests}`);
    }

    notes.push(`Duration: ${metadata.duration}${metadata.duration === "hourly" ? ` (${metadata.hours}h)` : ""}`);

    if( totalDays > 1 ){
        notes.push(`Day ${dayIndex + 1} of ${totalDays}`);
    }

    if( metadata.stoep_addon ){
        notes.push("+ Stoep (Outdoors) addon");
    }

    if( metadata.catering_requested ){
        notes.push(`Catering requested${metadata.catering_budget ? ` (budget: R${metadata.catering_budget})` : ""}`);
    }

    const selectedAmenities = Object.entries(metadata.amenities ?? {})
        .filter(([ , checked ]) => checked)
        .map(([ key ]) => bookingSettings.amenities?.[key]?.label ?? key);

    if( selectedAmenities.length ){
        notes.push(`Add-ons: ${selectedAmenities.join(", ")}`);
    }

    if( metadata.notes ){
        notes.push(`Special Notes: ${metadata.notes}`);
    }

    return notes.join(" | ");
}


/**
 * Stashes the full booking form data on the customer's Users record before handing off to
 * PayFast's hosted payment page, so the ITN (which only carries the email, amount and our
 * payment reference) can recover it. The metadata includes `payment_reference`, the
 * m_payment_id of the PayFast payment it belongs to. Requires a "Pending Booking Data" long text field on the Users table.
 */

export async function savePendingCoworkingBooking(metadata){
    const usersTable = new Airtable({ baseId, baseTable: TABLES.users });

    let userRecord = await usersTable.find(`{Email} = "${escapeFormulaValue(metadata.email)}"`);

    if( !userRecord ){
        userRecord = assertCreated(await usersTable.create({
            "First Name": metadata.first_name,
            "Last Name": metadata.last_name,
            "Email": metadata.email,
            "Phone/WhatsApp Number": metadata.phone
        }), "user");
    }

    await usersTable.update(userRecord.id, {
        "Pending Booking Data": JSON.stringify(metadata)
    });
}


/**
 * Recovers and clears the pending booking data stashed for this email by
 * savePendingCoworkingBooking, once PayFast confirms the payment succeeded. Only a stash for
 * this payment reference is claimed: if the customer started a newer booking in the meantime
 * (which overwrites the stash), nothing is returned and the newer booking's data is kept.
 */

export async function claimPendingCoworkingBooking(email, paymentReference){
    const usersTable = new Airtable({ baseId, baseTable: TABLES.users });

    const userRecord = await usersTable.find(`{Email} = "${escapeFormulaValue(email)}"`);
    const pendingData = userRecord?.fields?.["Pending Booking Data"];

    if( !pendingData ){
        return null;
    }

    let metadata;

    try {
        metadata = JSON.parse(pendingData);
    } catch(err) {
        console.error("Failed to parse pending booking data", err);
        return null;
    }

    if( metadata?.payment_reference !== paymentReference ){
        return null;
    }

    // The customer has already paid, so don't drop the booking just because clearing
    // the stash failed; a later booking by the same email overwrites it anyway.
    await usersTable.update(userRecord.id, { "Pending Booking Data": "" })
        .catch(err => console.error("Failed to clear pending booking data", err));

    return metadata;
}


/**
 * Has this payment already been recorded? PayFast repeats an ITN until it gets a 200, and
 * the stash is cleared the first time, so a repeat must not look like a lost booking.
 */

export async function coworkingPaymentRecorded(reference){
    const paymentsTable = new Airtable({ baseId, baseTable: TABLES.payments });

    return Boolean(await paymentsTable.find(`{Payment ID} = "${escapeFormulaValue(reference)}"`));
}


/**
 * Records a paid co-working booking in Airtable (Users, Co-Working Bookings, Payments tables),
 * idempotently keyed on PayFast's payment id (pf_payment_id).
 */

export async function recordCoworkingBooking({ reference, amountRands, paidAt, metadata }){
    const paymentsTable = new Airtable({ baseId, baseTable: TABLES.payments });

    const existingPayment = await paymentsTable.find(`{Payment ID} = "${escapeFormulaValue(reference)}"`);

    if( existingPayment ){
        return { created: false };
    }

    const usersTable = new Airtable({ baseId, baseTable: TABLES.users });
    const bookingsTable = new Airtable({ baseId, baseTable: TABLES.bookings });

    let userRecord = await usersTable.find(`{Email} = "${escapeFormulaValue(metadata.email)}"`);

    if( !userRecord ){
        userRecord = assertCreated(await usersTable.create({
            "First Name": metadata.first_name,
            "Last Name": metadata.last_name,
            "Email": metadata.email,
            "Phone/WhatsApp Number": metadata.phone
        }), "user");
    }

    // one Airtable booking entry per day, so venue staff can track entrance for each day booked
    const days = [
        { date: metadata.date, arrival: metadata.arrival },
        ...(metadata.additional_days ?? []).filter(day => day.date)
    ];

    const bookingRecords = [];

    for( const [ dayIndex, day ] of days.entries() ){
        const bookingRecord = assertCreated(await bookingsTable.create({
            "Booking ID": days.length > 1 ? `${reference}-day${dayIndex + 1}` : reference,
            "User": [ userRecord.id ],
            "Co-Working Space Name": metadata.workspace,
            "Booking Date": day.date,
            "Start Time": day.arrival,
            ...(metadata.duration === "hourly" ? { "End Time": addHoursToTime(day.arrival, metadata.hours) } : {}),
            "Status": "Confirmed",
            "Notes": buildNotes(metadata, dayIndex, days.length)
        }), "booking");

        bookingRecords.push(bookingRecord);
    }

    assertCreated(await paymentsTable.create({
        "Payment ID": reference,
        "User": [ userRecord.id ],
        "Co-Working Booking": bookingRecords.map(record => record.id),
        "Payment Amount": amountRands,
        "Payment Method": "PayFast",
        "Payment Timestamp": paidAt
    }, { typecast: true }), "payment");

    return { created: true, userRecord, bookingRecords };
}
