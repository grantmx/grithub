import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  initializeBody,
  parsePaymentReference,
  parseVerify,
  parseWebhook,
  paymentReference,
  readPaystackConfig,
  webhookSignature,
  webhookSignatureValid,
  webhookSourceAllowed,
} from "@/lib/paystack";
import { contentSecurityPolicy } from "@/lib/securityHeaders";

/** Paystack helpers (ADR-024, amended 2026-12-14). Keys here are made up, not Paystack's. */

const KEY = "sk_test_fake_key_for_tests_only";

describe("readPaystackConfig", () => {
  it("is off without a secret key, or with something that isn't one", () => {
    expect(readPaystackConfig({})).toBeNull();
    expect(readPaystackConfig({ PAYSTACK_SECRET_KEY: " " })).toBeNull();
    expect(readPaystackConfig({ PAYSTACK_SECRET_KEY: "pk_test_public" })).toBeNull();
    expect(readPaystackConfig({ PAYSTACK_SECRET_KEY: KEY })).toEqual({ mode: "test", secretKey: KEY });
    expect(readPaystackConfig({ PAYSTACK_SECRET_KEY: "sk_live_fake" })?.mode).toBe("live");
  });

  it("takes real orders in production only with a live key", () => {
    expect(readPaystackConfig({ PAYSTACK_SECRET_KEY: KEY, VERCEL_ENV: "production" })).toBeNull();
    expect(readPaystackConfig({ PAYSTACK_SECRET_KEY: "sk_live_fake", VERCEL_ENV: "production" })?.mode).toBe("live");
    expect(readPaystackConfig({ PAYSTACK_SECRET_KEY: KEY, VERCEL_ENV: "preview" })?.mode).toBe("test");
  });
});

describe("payment references", () => {
  it("adds a fresh suffix to the order reference each time, and reads the order number back", () => {
    const a = paymentReference("GRIT-1001");
    const b = paymentReference("GRIT-1001");
    expect(a).toMatch(/^GRIT-1001-[a-f0-9]{10}$/);
    expect(a).not.toBe(b);
    expect(parsePaymentReference("GRIT", a)).toBe(1001);
    expect(parsePaymentReference("GRIT", paymentReference("GRIT-1001", "k3x9q2mf"))).toBe(1001);
  });

  it("refuses other prefixes, bare order references and junk", () => {
    expect(parsePaymentReference("GRIT", "EVIL-1001-abcd1234")).toBeNull();
    expect(parsePaymentReference("GRIT", "GRIT-1001")).toBeNull();
    expect(parsePaymentReference("GRIT", "GRIT-1001-ab")).toBeNull();
    expect(parsePaymentReference("GRIT", "GRIT-1001-abcd1234;drop")).toBeNull();
    expect(parsePaymentReference("GRIT", null)).toBeNull();
  });
});

describe("initialize body", () => {
  it("sends cents as an integer in ZAR, the callback and cancel URLs, and ids only in metadata", () => {
    const body = initializeBody({
      email: " buyer@example.invalid ",
      reference: "GRIT-1001-abcd1234",
      amountCents: 45000,
      callbackUrl: "https://lms.test.invalid/orders/o1",
      cancelUrl: "https://lms.test.invalid/orders/o1/cancel",
      orderId: "o1",
      itemName: "x".repeat(300),
    });
    expect(body).toMatchObject({
      email: "buyer@example.invalid",
      amount: 45000,
      currency: "ZAR",
      reference: "GRIT-1001-abcd1234",
      callback_url: "https://lms.test.invalid/orders/o1",
      metadata: { order_id: "o1", cancel_action: "https://lms.test.invalid/orders/o1/cancel" },
    });
    expect([...body.metadata.custom_fields[0]!.value]).toHaveLength(200);
  });
});

describe("webhook checks", () => {
  const body = JSON.stringify({ event: "charge.success", data: { reference: "GRIT-1001-abcd1234", amount: 45000 } });

  it("signs with HMAC-SHA512 of the raw body and the secret key", () => {
    const sig = createHmac("sha512", KEY).update(body).digest("hex");
    expect(webhookSignature(body, KEY)).toBe(sig);
    expect(webhookSignatureValid(body, sig, KEY)).toBe(true);
    expect(webhookSignatureValid(body, sig.toUpperCase(), KEY)).toBe(true);
  });

  it("refuses a tampered body, another key, and missing or malformed signatures", () => {
    const sig = webhookSignature(body, KEY);
    expect(webhookSignatureValid(body.replace("45000", "4500"), sig, KEY)).toBe(false);
    expect(webhookSignatureValid(body, webhookSignature(body, "sk_test_other"), KEY)).toBe(false);
    expect(webhookSignatureValid(body, null, KEY)).toBe(false);
    expect(webhookSignatureValid(body, "abc", KEY)).toBe(false);
    expect(webhookSignatureValid(body, `${sig}00`, KEY)).toBe(false);
  });

  it("reads only the event and the reference", () => {
    expect(parseWebhook(body)).toEqual({ event: "charge.success", reference: "GRIT-1001-abcd1234" });
    expect(parseWebhook(JSON.stringify({ event: "transfer.success", data: {} }))).toEqual({ event: "transfer.success", reference: null });
    expect(parseWebhook("not json")).toBeNull();
    expect(parseWebhook("[]")).toBeNull();
    expect(parseWebhook(JSON.stringify({ data: {} }))).toBeNull();
  });

  it("reads a verify response, and nothing else", () => {
    const ok = { status: true, data: { status: "success", reference: "R", amount: 45000, currency: "ZAR", customer: {} } };
    expect(parseVerify(ok)).toEqual({ status: "success", reference: "R", amountCents: 45000, currency: "ZAR" });
    expect(parseVerify({ ...ok, status: false })).toBeNull();
    expect(parseVerify({ status: true, data: { ...ok.data, amount: "45000" } })).toBeNull();
    expect(parseVerify({ status: true, data: { ...ok.data, amount: 450.5 } })).toBeNull();
    expect(parseVerify(null)).toBeNull();
  });

  it("knows Paystack's published webhook addresses", () => {
    expect(webhookSourceAllowed("52.31.139.75")).toBe(true);
    expect(webhookSourceAllowed("::ffff:52.214.14.220")).toBe(true);
    expect(webhookSourceAllowed("52.31.139.76")).toBe(false);
    expect(webhookSourceAllowed("not-an-ip")).toBe(false);
    expect(webhookSourceAllowed(null)).toBe(false);
  });
});

describe("content security policy", () => {
  it("forms post only to the LMS (Paystack is reached by redirect, not a form)", () => {
    const csp = contentSecurityPolicy({ dev: false });
    const formAction = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("form-action"));
    expect(formAction).toBe("form-action 'self'");
  });
});
