import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  head: vi.fn(),
  get: vi.fn(),
  del: vi.fn(),
  list: vi.fn(),
  put: vi.fn(),
  issueSignedToken: vi.fn(),
  presignUrl: vi.fn(),
}));
vi.mock("@vercel/blob", () => sdk);

import { backupStore, evidenceStore } from "@/lib/server/evidenceStore";

/**
 * With BLOB_STORE_ID set (as `vercel env pull` does) the Blob SDK silently
 * switches to Vercel OIDC when no token is passed, and OIDC is refused outside
 * Vercel: `head` failed, was read as "not there", and every direct upload ended
 * with "The upload didn't finish". The store must always pass its own token.
 */
describe("evidence store credentials", () => {
  beforeEach(() => {
    vi.stubEnv("EVIDENCE_STORE", "blob");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_evid_secret");
    vi.stubEnv("BLOB_STORE_ID", "store_evid");
    sdk.head.mockResolvedValue({ pathname: "p", size: 1, contentType: "application/pdf" });
    sdk.issueSignedToken.mockResolvedValue({});
    sdk.presignUrl.mockResolvedValue({ presignedUrl: "https://example.invalid/x" });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("passes the evidence token explicitly on every call, even when BLOB_STORE_ID is set", async () => {
    const store = evidenceStore();
    await store.head("a/b.pdf");
    expect(sdk.head).toHaveBeenCalledWith("a/b.pdf", { token: "vercel_blob_rw_evid_secret" });
    sdk.get.mockResolvedValue(null);
    await store.read("a/b.pdf");
    expect(sdk.get).toHaveBeenCalledWith("a/b.pdf", { access: "private", token: "vercel_blob_rw_evid_secret" });
    await store.remove("a/b.pdf");
    expect(sdk.del).toHaveBeenCalledWith("a/b.pdf", { token: "vercel_blob_rw_evid_secret" });
    await store.signedGetUrl("a/b.pdf", 1000);
    expect(sdk.issueSignedToken).toHaveBeenCalledWith(expect.objectContaining({ pathname: "a/b.pdf", token: "vercel_blob_rw_evid_secret" }));
  });

  it("the backup store uses its own token and never issues signed links", async () => {
    const { store } = backupStore({ BACKUP_BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_back_secret", BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_evid_secret" });
    await store.head("backup.gz");
    expect(sdk.head).toHaveBeenCalledWith("backup.gz", { token: "vercel_blob_rw_back_secret" });
    await expect(store.signedGetUrl("backup.gz", 1000)).rejects.toThrow(/only issued for the evidence store/);
  });
});
