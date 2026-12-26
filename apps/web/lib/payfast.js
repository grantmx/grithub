import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { resolve4 } from "node:dns/promises";

/**
 * PayFast hosted checkout and ITN (Instant Transaction Notification) checks for
 * co-working bookings. Server-side only: it reads the merchant credentials.
 *
 * - The browser posts a signed form to PayFast's payment page (`checkoutFields`).
 * - PayFast then calls `pages/api/payfast/itn.js` server to server. That ITN is the only
 *   proof of payment: it is checked by signature, source address, merchant and PayFast's
 *   own validate call. The return URL never confirms anything.
 *
 * Env (names also registered in the root turbo.json): payfast_merchant_id,
 * payfast_merchant_key, payfast_passphrase, payfast_mode ("sandbox" | "live"), and optionally
 * payfast_allow_sandbox ("true" lets sandbox mode run in production).
 */

const HOSTS = {
    sandbox: "sandbox.payfast.co.za",
    live: "www.payfast.co.za"
};

// PayFast's published ITN source ranges (developers.payfast.co.za, "Valid IP ranges").
const ITN_RANGES = [
    "197.97.145.144/28",
    "41.74.179.192/27",
    "102.216.36.0/28",
    "102.216.36.128/28",
    "144.126.193.139/32"
];

// Hosts whose addresses may also send ITNs (resolved at request time).
const ITN_HOSTS = [
    "www.payfast.co.za",
    "sandbox.payfast.co.za",
    "w1w.payfast.co.za",
    "w2w.payfast.co.za"
];


/**
 * Credentials from the environment, or null when online payment is off. The passphrase is
 * required (it keys the signature). In production only live mode counts, so the sandbox can
 * never take real bookings, unless `payfast_allow_sandbox` is "true": a deliberate, temporary
 * switch for testing the sandbox on the production site (remove it afterwards).
 */

export function readPayfastConfig(env = process.env){
    const merchantId = env.payfast_merchant_id?.trim();
    const merchantKey = env.payfast_merchant_key?.trim();
    const passphrase = env.payfast_passphrase?.trim();
    const mode = env.payfast_mode?.trim();

    if( !merchantId || !merchantKey || !passphrase ) return null;
    if( mode !== "sandbox" && mode !== "live" ) return null;
    if( env.VERCEL_ENV === "production" && mode !== "live" && env.payfast_allow_sandbox?.trim() !== "true" ) return null;

    return { mode, merchantId, merchantKey, passphrase };
}


export const processUrl = mode => `https://${HOSTS[mode]}/eng/process`;
export const validateUrl = mode => `https://${HOSTS[mode]}/eng/query/validate`;


/**
 * PHP's urlencode(), which PayFast's signature uses: everything except letters, digits and
 * -_. is percent-encoded (upper-case hex), and spaces become "+".
 */

export function phpUrlencode(value){
    return encodeURIComponent(value)
        .replace(/[!'()*~]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
        .replace(/%20/g, "+");
}


/** MD5 over "key=value&..." (in the given order) plus the passphrase. */

export function signFields(fields, passphrase){
    const base = fields.map(([ key, value ]) => `${key}=${phpUrlencode(value)}`).join("&");

    return createHash("md5").update(`${base}&passphrase=${phpUrlencode(passphrase)}`).digest("hex");
}


/** Rand amounts as PayFast wants them: "450.00". */

export function formatAmount(rands){
    return Number(rands).toFixed(2);
}


function truncate(value, max){
    const chars = [ ...String(value ?? "").trim() ];

    return chars.length <= max ? chars.join("") : `${chars.slice(0, max - 1).join("")}…`;
}


/**
 * The hidden fields of the checkout form in PayFast's documented order, signature last.
 * Empty values are left out (they aren't signed). `customStr1` comes back unchanged in the
 * ITN, so it carries the email the pending booking was stashed under.
 */

export function checkoutFields(config, { returnUrl, cancelUrl, notifyUrl, firstName, lastName, email, reference, amountRands, itemName, itemDescription, customStr1 }){
    const fields = [
        [ "merchant_id", config.merchantId ],
        [ "merchant_key", config.merchantKey ],
        [ "return_url", returnUrl ],
        [ "cancel_url", cancelUrl ],
        [ "notify_url", notifyUrl ],
        [ "name_first", truncate(firstName, 100) ],
        [ "name_last", truncate(lastName, 100) ],
        [ "email_address", email ],
        [ "m_payment_id", reference ],
        [ "amount", formatAmount(amountRands) ],
        [ "item_name", truncate(itemName, 100) ],
        [ "item_description", truncate(itemDescription, 255) ],
        [ "custom_str1", truncate(customStr1, 255) ]
    ]
        .map(([ key, value ]) => [ key, String(value ?? "").trim() ])
        .filter(([ , value ]) => value !== "");

    return [ ...fields, [ "signature", signFields(fields, config.passphrase) ] ];
}


/** An ITN body ("a=1&b=2&signature=...") as ordered pairs; the signature covers them in this order. */

export function parseItn(body){
    return [ ...new URLSearchParams(body).entries() ];
}


/** The body sent back to PayFast's validate endpoint: every field but the signature. */

export function itnParamString(pairs){
    return pairs
        .filter(([ key ]) => key !== "signature")
        .map(([ key, value ]) => `${key}=${phpUrlencode(value)}`)
        .join("&");
}


export function itnSignatureValid(pairs, passphrase){
    const given = pairs.find(([ key ]) => key === "signature")?.[1];

    if( !given || !/^[a-f0-9]{32}$/i.test(given) ) return false;

    const fields = pairs.filter(([ key ]) => key !== "signature");
    const want = given.toLowerCase();

    if( signFields(fields, passphrase) === want ) return true;

    // PayFast's own Node sample encodes with encodeURIComponent (it leaves !'()*~ alone).
    // Both forms need the secret passphrase, so accepting either is safe.
    const encode = value => encodeURIComponent(value).replace(/%20/g, "+");
    const base = fields.map(([ key, value ]) => `${key}=${encode(value)}`).join("&");

    return createHash("md5").update(`${base}&passphrase=${encode(passphrase)}`).digest("hex") === want;
}


function ipv4ToInt(ip){
    return ip.split(".").reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;
}


export function ipInRanges(ip, ranges){
    const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;

    if( isIP(v4) !== 4 ) return false;

    const address = ipv4ToInt(v4);

    return ranges.some(range => {
        const [ base, bits = "32" ] = range.split("/");
        const length = Number(bits);
        const mask = length === 0 ? 0 : (~0 << (32 - length)) >>> 0;

        return (address & mask) === (ipv4ToInt(base) & mask);
    });
}


/** Published ranges first; then the addresses PayFast's own hosts resolve to now. */

export async function itnSourceAllowed(ip){
    if( !ip ) return false;
    if( ipInRanges(ip, ITN_RANGES) ) return true;

    const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
    const lists = await Promise.all(ITN_HOSTS.map(host => resolve4(host).catch(() => [])));

    return lists.some(list => list.includes(v4));
}


/**
 * PayFast's own confirmation of an ITN. Resolves true only for "VALID"; throws when PayFast
 * can't be reached (the ITN handler then answers 500 so PayFast retries).
 */

export async function validateItn(mode, paramString){
    const res = await fetch(validateUrl(mode), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: paramString,
        signal: AbortSignal.timeout(10_000)
    });

    if( !res.ok ) throw new Error(`PayFast validate returned HTTP ${res.status}`);

    return (await res.text()).trim() === "VALID";
}
