import { randomBytes } from "node:crypto";
import { savePendingCoworkingBooking } from "@/services/airtable/coworkingBookings";
import { checkoutFields, processUrl, readPayfastConfig } from "@/lib/payfast";

/**
 * Starts a co-working booking payment on PayFast. Stashes the whole booking on the customer's
 * Airtable Users record (the ITN recovers it by email + payment reference), then returns the
 * signed form fields for the browser to post to PayFast's hosted payment page.
 *
 * The amount comes from the browser's `cost` (computed in BookingDetails.jsx), not recomputed
 * on the server.
 */

export default async function handler(req, res){
    if( req.method !== "POST" ){
        return res.status(405).json({ message: "Method not allowed" });
    }

    const config = readPayfastConfig();

    if( !config ){
        console.error("PayFast isn't configured (payfast_merchant_id, payfast_merchant_key, payfast_passphrase, payfast_mode)");
        return res.status(503).json({ message: "Online payment isn't available right now." });
    }

    const booking = req.body;
    const { first_name, last_name, email, cost, workspace } = booking ?? {};
    const amountRands = Math.round(Number(cost));

    if( !email || !first_name || !Number.isFinite(amountRands) || amountRands <= 0 ){
        return res.status(400).json({ message: "We couldn't start your payment. Please try again." });
    }

    // One reference per payment attempt; it comes back as m_payment_id in the ITN.
    const reference = `COWORK-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;

    try {
        await savePendingCoworkingBooking({ ...booking, cost: amountRands, payment_reference: reference });
    } catch(err) {
        console.error("Failed to save pending co-working booking", err);
        return res.status(400).json({ message: "We couldn't start your payment. Please try again." });
    }

    const site = process.env.NEXT_PUBLIC_url ?? "https://grithub.org.za";

    res.status(200).json({
        action: processUrl(config.mode),
        fields: checkoutFields(config, {
            returnUrl: `${site}/cowork/book/success`,
            cancelUrl: `${site}/cowork/book/cancel`,
            notifyUrl: `${site}/api/payfast/itn`,
            firstName: first_name,
            lastName: last_name,
            email,
            reference,
            amountRands,
            itemName: `Co-working booking${workspace ? `: ${workspace}` : ""}`,
            customStr1: email
        })
    });
}
