import { Suspense } from "react";
import { redirect } from "next/navigation";
import PaystackService from "@/services/paystack/paystack.service";
import { claimPendingCoworkingBooking, recordCoworkingBooking } from "@/services/airtable/coworkingBookings";


// This route has no UI of its own — it always ends in a redirect — but the
// verify/record/email work it does first is uncached, blocking data access.
// With cacheComponents enabled, that has to happen inside a Suspense boundary
// so it doesn't block the (otherwise static) page shell from prerendering.
function PaymentCallbackPage(props){
    return (
        <Suspense>
            <PaymentCallback {...props} />
        </Suspense>
    );
}


async function PaymentCallback({ searchParams }){
    const { reference, trxref } = await searchParams ?? {};
    const paystackReference = reference ?? trxref;

    if( !paystackReference ){
        redirect("/cowork/book/cancel");
    }

    const paystack = new PaystackService();
    let transaction;

    try {
        transaction = await paystack.verifyTransaction(paystackReference);
    } catch(err) {
        console.error(err);
        redirect("/cowork/book/cancel");
    }

    if( transaction?.status !== "success" ){
        redirect("/cowork/book/cancel");
    }

    // Payment has already succeeded at this point — surface success to the customer
    // even if recovering the booking details or the Airtable/email side-effects below
    // fail, and just log for follow-up. The hosted Paystack page only round-trips the
    // customer's email/amount, so the rest of the booking is recovered from the
    // "Pending Booking Data" stashed on their Users record before checkout.
    //
    // GRIT Hub staff are emailed in every case (booking recorded, recording failed, or no
    // booking data found) so a paid booking never goes unnoticed.
    const amountRands = transaction.amount / 100;
    let metadata = null;
    let created = false;
    let problem = null;

    try {
        metadata = await claimPendingCoworkingBooking(transaction.customer?.email);

        if( !metadata ){
            problem = "no pending booking details were found for this email";
            console.error("No pending co-working booking found for", transaction.customer?.email, paystackReference);
        } else {
            ({ created } = await recordCoworkingBooking({
                reference: paystackReference,
                amountRands,
                paidAt: transaction.paid_at,
                metadata
            }));
        }
    } catch(err) {
        problem = "saving the booking to Airtable failed";
        console.error("Failed to record co-working booking in Airtable", err);
    }

    try {
        await sendBookingEmails({ metadata, created, problem, transaction, reference: paystackReference, amountRands });
    } catch(err) {
        console.error("Failed to send booking emails", err);
    }

    redirect("/cowork/book/success");
}


async function sendBookingEmails({ metadata, created, problem, transaction, reference, amountRands }){
    const { sendBookingConfirmationEmail } = await import("@/services/emails/sendBookingConfirmationEmail");
    const { sendBookingNotificationEmail, sendUnmatchedBookingPaymentEmail } = await import("@/services/emails/sendBookingNotificationEmail");

    if( metadata && ( created || problem ) ){
        // created === false with no problem means the callback was reloaded: already emailed.
        await sendBookingConfirmationEmail({ metadata, amountRands })
            .catch(err => console.error("Failed to send booking confirmation email", err));

        await sendBookingNotificationEmail({
            metadata,
            amountRands,
            reference,
            paidAt: transaction.paid_at,
            warning: problem ? `${problem}. Add it to Airtable manually.` : undefined
        }).catch(err => console.error("Failed to send booking notification email", err));
    } else if( problem ){
        await sendUnmatchedBookingPaymentEmail({ transaction, reference, reason: problem })
            .catch(err => console.error("Failed to send unmatched booking payment email", err));
    }
}


export default PaymentCallbackPage;
