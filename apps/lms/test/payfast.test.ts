import { describe, expect, it } from "vitest";
import {
  amountToCents,
  centsToAmount,
  checkoutFields,
  ipInRanges,
  itnParamString,
  itnSignatureValid,
  parseItn,
  parseOrderReference,
  phpUrlencode,
  processUrl,
  readPayfastConfig,
  signFields,
  validateUrl,
  PAYFAST_ITN_RANGES,
} from "@/lib/payfast";
import { contentSecurityPolicy } from "@/lib/securityHeaders";

/** PayFast helpers (ADR-024). Credentials here are made up, not PayFast's. */

const CONFIG = { mode: "sandbox" as const, merchantId: "10000999", merchantKey: "fakekey123", passphrase: "fake passphrase!" };

describe("readPayfastConfig", () => {
  const full = { PAYFAST_MERCHANT_ID: "1", PAYFAST_MERCHANT_KEY: "k", PAYFAST_PASSPHRASE: "p", PAYFAST_MODE: "sandbox" };

  it("is off unless every credential is set, the passphrase included", () => {
    expect(readPayfastConfig({})).toBeNull();
    expect(readPayfastConfig({ ...full, PAYFAST_PASSPHRASE: "" })).toBeNull();
    expect(readPayfastConfig({ ...full, PAYFAST_MODE: "test" })).toBeNull();
    expect(readPayfastConfig(full)).toEqual({ mode: "sandbox", merchantId: "1", merchantKey: "k", passphrase: "p" });
  });

  it("production only takes live credentials, so the sandbox never takes real orders", () => {
    expect(readPayfastConfig({ ...full, VERCEL_ENV: "production" })).toBeNull();
    expect(readPayfastConfig({ ...full, PAYFAST_MODE: "live", VERCEL_ENV: "production" })?.mode).toBe("live");
    expect(readPayfastConfig({ ...full, VERCEL_ENV: "preview" })?.mode).toBe("sandbox");
  });

  it("points sandbox and live at the right hosts", () => {
    expect(processUrl("sandbox")).toBe("https://sandbox.payfast.co.za/eng/process");
    expect(processUrl("live")).toBe("https://www.payfast.co.za/eng/process");
    expect(validateUrl("live")).toBe("https://www.payfast.co.za/eng/query/validate");
  });
});

describe("encoding and amounts", () => {
  it("encodes like PHP's urlencode (PayFast's signature)", () => {
    expect(phpUrlencode("Hello World!")).toBe("Hello+World%21");
    expect(phpUrlencode("R&D (test)*'~")).toBe("R%26D+%28test%29%2A%27%7E");
    expect(phpUrlencode("https://x.invalid/a?b=c")).toBe("https%3A%2F%2Fx.invalid%2Fa%3Fb%3Dc");
    expect(phpUrlencode("a-b_c.d")).toBe("a-b_c.d");
  });

  it("converts cents to PayFast amounts and back", () => {
    expect(centsToAmount(45000)).toBe("450.00");
    expect(centsToAmount(125050)).toBe("1250.50");
    expect(centsToAmount(5)).toBe("0.05");
    expect(amountToCents("450.00")).toBe(45000);
    expect(amountToCents("450")).toBe(45000);
    expect(amountToCents("1250.5")).toBe(125050);
    expect(amountToCents("-1")).toBeNull();
    expect(amountToCents("1e3")).toBeNull();
    expect(amountToCents(undefined)).toBeNull();
  });

  it("reads order references with the tenant prefix only", () => {
    expect(parseOrderReference("GRIT", "GRIT-1001")).toBe(1001);
    expect(parseOrderReference("GRIT", "OTHER-1001")).toBeNull();
    expect(parseOrderReference("GRIT", "GRIT-")).toBeNull();
    expect(parseOrderReference("GRIT", "GRIT-1001; drop")).toBeNull();
  });
});

describe("checkout fields", () => {
  const input = {
    returnUrl: "https://lms.test.invalid/orders/o1",
    cancelUrl: "https://lms.test.invalid/orders/o1/cancel",
    notifyUrl: "https://lms.test.invalid/api/payfast/itn",
    email: "buyer@example.invalid",
    reference: "GRIT-1001",
    amountCents: 45000,
    itemName: "Customer Service Basics (fake)",
  };

  it("lists PayFast's fields in its order with the signature last", () => {
    const fields = checkoutFields(CONFIG, input);
    expect(fields.map(([k]) => k)).toEqual([
      "merchant_id",
      "merchant_key",
      "return_url",
      "cancel_url",
      "notify_url",
      "email_address",
      "m_payment_id",
      "amount",
      "item_name",
      "signature",
    ]);
    expect(Object.fromEntries(fields).amount).toBe("450.00");
    const unsigned = fields.slice(0, -1);
    expect(fields.at(-1)![1]).toBe(signFields(unsigned, CONFIG.passphrase));
    expect(fields.at(-1)![1]).toMatch(/^[a-f0-9]{32}$/);
  });

  it("changes the signature when the amount or passphrase changes", () => {
    const sig = (f: [string, string][]) => f.at(-1)![1];
    const a = sig(checkoutFields(CONFIG, input));
    expect(sig(checkoutFields(CONFIG, { ...input, amountCents: 100 }))).not.toBe(a);
    expect(sig(checkoutFields({ ...CONFIG, passphrase: "other" }, input))).not.toBe(a);
  });

  it("cuts long item names to PayFast's 100 characters", () => {
    const name = Object.fromEntries(checkoutFields(CONFIG, { ...input, itemName: "x".repeat(150) })).item_name!;
    expect([...name]).toHaveLength(100);
  });
});

describe("ITN checks", () => {
  const itn = (passphrase = CONFIG.passphrase) => {
    const fields: [string, string][] = [
      ["m_payment_id", "GRIT-1001"],
      ["pf_payment_id", "1234567"],
      ["payment_status", "COMPLETE"],
      ["item_name", "Customer Service Basics (fake)"],
      ["item_description", ""],
      ["amount_gross", "450.00"],
      ["amount_fee", "-10.35"],
      ["amount_net", "439.65"],
      ["name_first", "Fake"],
      ["email_address", "buyer@example.invalid"],
      ["merchant_id", CONFIG.merchantId],
    ];
    return [...fields, ["signature", signFields(fields, passphrase)]] as [string, string][];
  };
  const body = (pairs: [string, string][]) => new URLSearchParams(pairs).toString();

  it("accepts PayFast's signature and refuses a tampered or unsigned body", () => {
    const pairs = parseItn(body(itn()));
    expect(itnSignatureValid(pairs, CONFIG.passphrase)).toBe(true);
    expect(itnSignatureValid(pairs, "wrong")).toBe(false);
    const tampered = pairs.map(([k, v]) => [k, k === "amount_gross" ? "4.50" : v] as [string, string]);
    expect(itnSignatureValid(tampered, CONFIG.passphrase)).toBe(false);
    expect(itnSignatureValid(pairs.filter(([k]) => k !== "signature"), CONFIG.passphrase)).toBe(false);
  });

  it("sends PayFast back every field but the signature, in order", () => {
    const s = itnParamString(parseItn(body(itn())));
    expect(s.startsWith("m_payment_id=GRIT-1001&pf_payment_id=1234567&")).toBe(true);
    expect(s).not.toContain("signature");
    expect(s).toContain("item_description=&");
  });

  it("knows PayFast's published source ranges", () => {
    expect(ipInRanges("197.97.145.150", PAYFAST_ITN_RANGES)).toBe(true);
    expect(ipInRanges("41.74.179.200", PAYFAST_ITN_RANGES)).toBe(true);
    expect(ipInRanges("::ffff:144.126.193.139", PAYFAST_ITN_RANGES)).toBe(true);
    expect(ipInRanges("197.97.145.160", PAYFAST_ITN_RANGES)).toBe(false);
    expect(ipInRanges("10.0.0.1", PAYFAST_ITN_RANGES)).toBe(false);
    expect(ipInRanges("not-an-ip", PAYFAST_ITN_RANGES)).toBe(false);
  });
});

describe("content security policy", () => {
  it("lets the checkout form post to PayFast and nowhere else new", () => {
    const csp = contentSecurityPolicy({ dev: false });
    const formAction = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("form-action"))!;
    expect(formAction).toContain("https://sandbox.payfast.co.za");
    expect(formAction).toContain("https://www.payfast.co.za");
    expect(formAction.split(" ").filter((h) => h.startsWith("https:")).every((h) => /payfast\.(co\.za|io)$/.test(h))).toBe(true);
  });
});
