import { claimPendingCoworkingBooking, coworkingPaymentRecorded, recordCoworkingBooking } from "@/services/airtable/coworkingBookings";
import { formatAmount, itnParamString, itnSignatureValid, itnSourceAllowed, parseItn, readPayfastConfig, validateItn } from "@/lib/payfast";

/**
 * PayFast ITN (Instant Transaction Notification) for co-working bookings, server to server.
 * It is the only thing that confirms a booking payment: the return URL just shows a page.
 *
 * Checked in order: signature (needs the raw, ordered body), PayFast's source address,
 * merchant id, then PayFast's own validate call. Rejections answer 400 and log a reason code
 * only (the body holds the customer's details). A validate call that can't reach PayFast
 * answers 500 so PayFast retries. Once the ITN is genuine it always answers 200, even if
 * recording the booking fails, because the money has been taken: staff are emailed instead.
 */

export const config = {
    api: { bodyParser: false }
};


function readRawBody(req, limit = 20_000){
    return new Promise((resolve, reject) => {
        let body = "";

        req.setEncoding("utf8");
        req.on("data", chunk => {
            body += chunk;

            if( body.length > limit ){
                reject(new Error("too_large"));
                req.destroy();
            }
        });
        req.on("end", () => resolve(body));
        req.on("error", reject);
    });
}


function clientIp(req){
    return req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.headers["x-real-ip"] || req.socket?.remoteAddress || null;
}


export default async function handler(req, res){
    if( req.method !== "POST" ){
        return res.status(405).end();
    }

    const reject = reason => {
        console.error(`[payfast] ITN rejected: ${reason}`);
        return res.status(400).end();
    };

    const payfast = readPayfastConfig();

    if( !payfast ) return reject("payments_off");

    let body;

    try {
        body = await readRawBody(req);
    } catch(err) {
        return reject(err.message);
    }

    const pairs = parseItn(body);
    const get = key => pairs.find(([ name ]) => name === key)?.[1];

    if( !itnSignatureValid(pairs, payfast.passphrase) ) return reject("signature");
    if( !(await itnSourceAllowed(clientIp(req))) ) return reject("source");
    if( get("merchant_id") !== payfast.merchantId ) return reject("merchant");

    const reference = get("m_payment_id");

    if( !reference?.startsWith("COWORK-") ) return reject("reference");

    try {
        if( !(await validateItn(payfast.mode, itnParamString(pairs))) ) return reject("not_valid");
    } catch(err) {
        console.error(`[payfast] validate failed: ${err.message}`);
        return res.status(500).end();
    }

    // Failed or cancelled payments need nothing from us: no booking was made.
    if( get("payment_status") !== "COMPLETE" ){
        return res.status(200).send("OK");
    }

    try {
        await recordPaidBooking({ reference, get });
    } catch(err) {
        console.error("[payfast] could not finish a paid booking", err);
    }

    return res.status(200).send("OK");
}


async function recordPaidBooking({ reference, get }){
    const pfPaymentId = get("pf_payment_id")?.trim();

    if( !pfPaymentId || !/^[A-Za-z0-9_-]{1,64}$/.test(pfPaymentId) ){
        throw new Error("ITN has no usable pf_payment_id");
    }

    // A repeated ITN (PayFast retries until it gets a 200): already recorded and emailed.
    if( await coworkingPaymentRecorded(pfPaymentId) ) return;

    const amountRands = Number(get("amount_gross"));
    const email = get("custom_str1") || get("email_address");
    const paidAt = new Date().toISOString();
    const payer = {
        name: `${get("name_first") ?? ""} ${get("name_last") ?? ""}`.trim(),
        email: get("email_address") || email
    };

    let metadata = null;
    let created = false;
    let problem = null;

    try {
        metadata = await claimPendingCoworkingBooking(email, reference);

        if( !metadata ){
            problem = "no pending booking details were found for this payment";
            console.error("No pending co-working booking found for", reference);
        } else {
            if( formatAmount(metadata.cost) !== formatAmount(amountRands) ){
                problem = `the amount paid (${formatAmount(amountRands)}) differs from the booking total (${formatAmount(metadata.cost)})`;
            }

            ({ created } = await recordCoworkingBooking({ reference: pfPaymentId, amountRands, paidAt, metadata }));
        }
    } catch(err) {
        problem = "saving the booking to Airtable failed";
        console.error("Failed to record co-working booking in Airtable", err);
    }

    try {
        await sendBookingEmails({ metadata, created, problem, payer, reference: pfPaymentId, amountRands, paidAt });
    } catch(err) {
        console.error("Failed to send booking emails", err);
    }
}


// GRIT Hub staff are emailed in every case (booking recorded, recording failed, or no booking
// data found) so a paid booking never goes unnoticed.
async function sendBookingEmails({ metadata, created, problem, payer, reference, amountRands, paidAt }){
    const { sendBookingConfirmationEmail } = await import("@/services/emails/sendBookingConfirmationEmail");
    const { sendBookingNotificationEmail, sendUnmatchedBookingPaymentEmail } = await import("@/services/emails/sendBookingNotificationEmail");

    if( metadata && ( created || problem ) ){
        await sendBookingConfirmationEmail({ metadata, amountRands })
            .catch(err => console.error("Failed to send booking confirmation email", err));

        await sendBookingNotificationEmail({
            metadata,
            amountRands,
            reference,
            paidAt,
            warning: problem ? `${problem}. Check it in Airtable.` : undefined
        }).catch(err => console.error("Failed to send booking notification email", err));
    } else if( problem ){
        await sendUnmatchedBookingPaymentEmail({ payer, amountRands, paidAt, reference, reason: problem })
            .catch(err => console.error("Failed to send unmatched booking payment email", err));
    }
}
