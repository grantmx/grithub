import { render } from "mjml-react";
import StandardEmail from "@/components/emails/StandardEmail";
import ResendService from "@/services/resend.service";
import formatPrice from "@/lib/utils/formatPrice";
import { bookingSettings, bookingNotificationEmail } from "@/lib/constants";


// Booking fields are typed in by the customer, so never drop them into HTML as-is.
export function escapeHtml(value){
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}


function row(label, value){
    return value ? `<li><strong>${label}</strong>: ${escapeHtml(value)}</li>` : "";
}


/**
 * Internal alert for GRIT Hub staff: a co-working booking has been paid.
 * Sent in addition to the customer's confirmation email, with Reply-To set to the customer.
 */

export async function sendBookingNotificationEmail({ metadata, amountRands, reference, paidAt, warning }){
    const workspace = metadata.stoep_addon
        ? `${metadata.workspace} + Stoep (Outdoors)`
        : metadata.workspace;

    const duration = metadata.duration === "hourly"
        ? `Hourly (${metadata.hours} hour${metadata.hours > 1 ? "s" : ""})`
        : metadata.duration;

    const selectedAmenities = Object.entries(metadata.amenities ?? {})
        .filter(([ , checked ]) => checked)
        .map(([ key ]) => bookingSettings.amenities?.[key]?.label ?? key);

    const additionalDays = (metadata.additional_days ?? []).filter(day => day.date);

    const customerName = `${metadata.first_name ?? ""} ${metadata.last_name ?? ""}`.trim();

    const message = `
        <p>A co-working booking has been paid for on the website.</p>
        ${warning ? `<p><strong>Attention</strong>: ${escapeHtml(warning)}</p>` : ""}
        <p><strong>Customer</strong></p>
        <ul>
            ${row("Name", customerName)}
            <li><strong>Email</strong>: <a href="mailto:${escapeHtml(metadata.email)}">${escapeHtml(metadata.email)}</a></li>
            ${row("Phone/WhatsApp", metadata.phone)}
        </ul>
        <p><strong>Booking</strong></p>
        <ul>
            ${row("Workspace", workspace)}
            ${row("Date", metadata.date)}
            ${row("Arrival", metadata.arrival)}
            ${additionalDays.map(day => `<li><strong>Additional Day</strong>: ${escapeHtml(day.date)} @ ${escapeHtml(day.arrival)}</li>`).join("")}
            ${row("Duration", duration)}
            ${row("Guests", metadata.guests)}
            ${metadata.catering_requested ? `<li><strong>Catering</strong>: Requested${metadata.catering_budget ? ` (budget: ${escapeHtml(formatPrice(metadata.catering_budget))})` : ""}</li>` : ""}
            ${selectedAmenities.length ? row("Add-ons", selectedAmenities.join(", ")) : ""}
            ${row("Special Notes", metadata.notes)}
        </ul>
        <p><strong>Payment</strong></p>
        <ul>
            <li><strong>Paid</strong>: ${escapeHtml(formatPrice(amountRands))} via Paystack</li>
            ${row("Paid at", paidAt)}
            ${row("Paystack reference", reference)}
        </ul>
    `;

    const { html } = render(StandardEmail({ heading: "New co-working booking", message }), { validationLevel: "soft" });

    const resend = new ResendService({
        to: bookingNotificationEmail,
        replyTo: metadata.email,
        subject: `New booking: ${customerName || metadata.email} - ${metadata.workspace} on ${metadata.date}`,
        html
    });

    return await resend.send();
}


/**
 * Internal alert: Paystack confirmed a payment on the bookings page but we couldn't match it to a
 * stored booking (or save it), so someone has to follow up by hand. Only what Paystack told us.
 */

export async function sendUnmatchedBookingPaymentEmail({ transaction, reference, reason }){
    const customer = transaction.customer ?? {};
    const customerName = `${customer.first_name ?? ""} ${customer.last_name ?? ""}`.trim();

    const message = `
        <p>A payment was received on the co-working bookings page, but the booking details were not recorded automatically (${escapeHtml(reason)}). Please follow up with the customer.</p>
        <ul>
            ${row("Name", customerName)}
            ${row("Email", customer.email)}
            <li><strong>Paid</strong>: ${escapeHtml(formatPrice(transaction.amount / 100))} via Paystack</li>
            ${row("Paid at", transaction.paid_at)}
            ${row("Paystack reference", reference)}
        </ul>
    `;

    const { html } = render(StandardEmail({ heading: "Booking payment needs follow-up", message }), { validationLevel: "soft" });

    const resend = new ResendService({
        to: bookingNotificationEmail,
        replyTo: customer.email,
        subject: `Booking payment needs follow-up: ${customer.email ?? reference}`,
        html
    });

    return await resend.send();
}
