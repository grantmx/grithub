import { describe, expect, it } from "vitest";
import { devLogin } from "@/lib/server/devAuth";

const base = {
  LMS_DEV_LOGIN_EMAIL: " Dev@Example.test ",
  NODE_ENV: "development",
  WEBAUTHN_ORIGIN: "http://localhost:3002",
};

describe("dev login bypass guard", () => {
  it("is on for next dev on localhost, with the chosen email", () => {
    expect(devLogin(base)).toEqual({ email: "dev@example.test" });
    expect(
      devLogin({ ...base, WEBAUTHN_ORIGIN: "http://127.0.0.1:3002" }),
    ).toEqual({ email: "dev@example.test" });
  });

  it("falls back to the default user when no email is set", () => {
    expect(devLogin({ ...base, LMS_DEV_LOGIN_EMAIL: undefined })).toEqual({
      email: null,
    });
    expect(devLogin({ ...base, LMS_DEV_LOGIN_EMAIL: "" })).toEqual({
      email: null,
    });
  });

  it("can be switched off", () => {
    expect(devLogin({ ...base, LMS_DEV_LOGIN_EMAIL: "off" })).toBeNull();
    expect(devLogin({ ...base, LMS_DEV_LOGIN_EMAIL: "false" })).toBeNull();
  });

  it("is off outside development", () => {
    expect(devLogin({ ...base, NODE_ENV: "production" })).toBeNull();
    expect(devLogin({ ...base, NODE_ENV: "test" })).toBeNull();
    expect(devLogin({ ...base, NODE_ENV: undefined })).toBeNull();
  });

  it("is off for any non-localhost origin", () => {
    expect(
      devLogin({ ...base, WEBAUTHN_ORIGIN: "https://lms.example.org" }),
    ).toBeNull();
    expect(
      devLogin({ ...base, WEBAUTHN_ORIGIN: "http://localhost.evil.test" }),
    ).toBeNull();
    expect(devLogin({ ...base, WEBAUTHN_ORIGIN: "not a url" })).toBeNull();
  });
});
