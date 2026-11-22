import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { callRecoveryAdmin, recoveryConfig } from "./plp-supabase-admin-recovery";

const staging = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_admin",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic_test_only",
};

describe("PLP Supabase admin recovery boundary", () => {
  it("refuses production, non-staging or wrong Supabase project before networking", async () => {
    const fetcher = vi.fn();
    for (const env of [
      { ...staging, VITE_PLP_RUNTIME_ENVIRONMENT: "production" },
      { ...staging, VITE_PLP_BACKEND_SOURCE: "supabase_prod" },
      { ...staging, VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co" },
    ]) {
      await expect(callRecoveryAdmin(env, "loginAdmin", { username: "test", password: "test" },
        fetcher as unknown as typeof fetch)).rejects.toThrow();
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("never permits a secret key or wildcard project URL", () => {
    expect(() => recoveryConfig({
      ...staging, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_do_not_use",
    })).toThrow();
    expect(() => recoveryConfig({
      ...staging, VITE_SUPABASE_URL: "https://other.supabase.co",
    })).toThrow();
  });

  it("sends an opaque admin operation only to the isolated DEV function", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true, json: async () => ({ result: { rows: [], totalMatched: 0 } }),
    }));
    const result = await callRecoveryAdmin<{ rows: unknown[]; totalMatched: number }>(
      staging, "listPendingProfileUpdateRequests",
      { adminToken: "synthetic_token", limit: 25 },
      fetcher as unknown as typeof fetch,
    );
    expect(result).toEqual({ rows: [], totalMatched: 0 });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://rlbyswuwtbhssbicgeao.supabase.co/functions/v1/plp-admin");
    expect(init?.headers).toEqual({
      "content-type": "application/json",
      apikey: staging.VITE_SUPABASE_PUBLISHABLE_KEY,
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      operation: "listPendingProfileUpdateRequests",
      args: { adminToken: "synthetic_token", limit: 25 },
    });
    expect(init?.cache).toBe("no-store");
    expect(JSON.stringify(init)).not.toContain("service_role");
  });

  it("fails closed for RBAC denial and malformed success responses", async () => {
    const denied = vi.fn(async () => ({ ok: false, status: 403 }));
    await expect(callRecoveryAdmin(staging, "reviewProfileUpdateRequest",
      { adminToken: "fake", requestId: "fake", decision: "approved" },
      denied as unknown as typeof fetch)).rejects.toThrow("Akses admin ditolak");
    const malformed = vi.fn(async () => ({ ok: true, json: async () => ({ error: { message: "secret" } }) }));
    await expect(callRecoveryAdmin(staging, "getCurrentAdminAccess",
      { adminToken: "fake" }, malformed as unknown as typeof fetch))
      .rejects.toThrow("Respons layanan admin tidak valid");
  });
  it("mounts the recovery route before any missing Convex check and without Convex provider wrappers", () => {
    const root = readFileSync("src/components/root/RootApp.tsx", "utf8");
    const recovery = root.indexOf("if (isSupabaseAdminRecoveryRoute) {");
    const missingBackend = root.indexOf("if (!convex) {");
    expect(recovery).toBeGreaterThan(-1);
    expect(missingBackend).toBeGreaterThan(recovery);
    const recoveryBranch = root.slice(recovery, missingBackend);
    expect(recoveryBranch).toContain("<Outlet />");
    expect(recoveryBranch).not.toContain("ConvexProvider");
    expect(recoveryBranch).not.toContain("PushSubscriptionLifecycle");
    expect(root).toContain('pathname === "/admin/recovery"');
  });

});
