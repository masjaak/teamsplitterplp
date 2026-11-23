import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  callRecoveryAdmin,
  recoveryConfig,
  type RecoveryOperation,
} from "./plp-supabase-admin-recovery";

const staging = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_admin",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic_test_only",
};
const production = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "production",
  VITE_PLP_BACKEND_SOURCE: "supabase_prod_core",
  VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co",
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
      await expect(
        callRecoveryAdmin(
          env,
          "loginAdmin",
          { username: "test", password: "test" },
          fetcher as unknown as typeof fetch,
        ),
      ).rejects.toThrow();
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("never permits a secret key or wildcard project URL", () => {
    expect(() =>
      recoveryConfig({
        ...staging,
        VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_do_not_use",
      }),
    ).toThrow();
    expect(() =>
      recoveryConfig({
        ...staging,
        VITE_SUPABASE_URL: "https://other.supabase.co",
      }),
    ).toThrow();
  });

  it("sends an opaque admin operation only to the isolated DEV function", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      json: async () => ({ result: { rows: [], totalMatched: 0 } }),
    }));
    const result = await callRecoveryAdmin<{ rows: unknown[]; totalMatched: number }>(
      staging,
      "listPendingProfileUpdateRequests",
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

  it("permits profile-update review in PROD while keeping claims fail-closed", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      json: async () => ({
        result: { rows: [], totalMatched: 0, hasMore: false, nextCursor: null },
      }),
    }));
    const reviewOperations: Array<{ operation: RecoveryOperation; args: Record<string, unknown> }> =
      [
        {
          operation: "listPendingProfileUpdateRequests",
          args: { adminToken: "synthetic-admin-token", limit: 25 },
        },
        {
          operation: "reviewProfileUpdateRequest",
          args: {
            adminToken: "synthetic-admin-token",
            requestId: "synthetic-request",
            decision: "approved",
          },
        },
      ];

    for (const { operation, args } of reviewOperations) {
      await expect(
        callRecoveryAdmin(production, operation, args, fetcher as unknown as typeof fetch),
      ).resolves.toMatchObject({ rows: [], totalMatched: 0 });
    }

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "https://suvtgnqkjbafvaqcnpes.supabase.co/functions/v1/plp-admin",
      "https://suvtgnqkjbafvaqcnpes.supabase.co/functions/v1/plp-admin",
    ]);
    const denied = vi.fn();
    await expect(
      callRecoveryAdmin(
        production,
        "listPendingMemberClaims",
        { adminToken: "synthetic-admin-token" },
        denied as unknown as typeof fetch,
      ),
    ).rejects.toThrow("Operation not enabled on the production admin backend.");
    expect(denied).not.toHaveBeenCalled();
  });

  it("permits portal settings operations only in the explicitly configured DEV runtime", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      json: async () => ({ result: { portalStatus: "open" } }),
    }));
    await expect(
      callRecoveryAdmin(staging, "getSettings", {}, fetcher as unknown as typeof fetch),
    ).resolves.toMatchObject({ portalStatus: "open" });
    await expect(
      callRecoveryAdmin(
        staging,
        "setPortalStatus",
        { adminToken: "synthetic-admin-token", id: "synthetic-settings", status: "maintenance" },
        fetcher as unknown as typeof fetch,
      ),
    ).resolves.toMatchObject({ portalStatus: "open" });
    expect(fetcher).toHaveBeenCalledTimes(2);

    const denied = vi.fn();
    for (const operation of ["getSettings", "setPortalStatus"] as const) {
      await expect(
        callRecoveryAdmin(production, operation, {}, denied as unknown as typeof fetch),
      ).rejects.toThrow("Operation not enabled on the production admin backend.");
    }
    expect(denied).not.toHaveBeenCalled();
  });

  it("fails closed for RBAC denial and malformed success responses", async () => {
    const denied = vi.fn(async () => ({ ok: false, status: 403 }));
    await expect(
      callRecoveryAdmin(
        staging,
        "reviewProfileUpdateRequest",
        { adminToken: "fake", requestId: "fake", decision: "approved" },
        denied as unknown as typeof fetch,
      ),
    ).rejects.toThrow("Akses admin ditolak");
    const malformed = vi.fn(async () => ({
      ok: true,
      json: async () => ({ error: { message: "secret" } }),
    }));
    await expect(
      callRecoveryAdmin(
        staging,
        "getCurrentAdminAccess",
        { adminToken: "fake" },
        malformed as unknown as typeof fetch,
      ),
    ).rejects.toThrow("Respons layanan admin tidak valid");
  });
  it("mounts canonical Supabase admin routes before any missing Convex check", () => {
    const root = readFileSync("src/components/root/RootApp.tsx", "utf8");
    const admin = root.indexOf("if (isSupabaseAdminRoute) {");
    const missingBackend = root.indexOf("if (!convex) {");
    expect(admin).toBeGreaterThan(-1);
    expect(missingBackend).toBeGreaterThan(admin);
    const adminBranch = root.slice(admin, missingBackend);
    expect(adminBranch).toContain("<Outlet />");
    expect(adminBranch).not.toContain("AdminRecoveryPage");
    expect(adminBranch).not.toContain("ConvexProvider");
    expect(adminBranch).not.toContain("PushSubscriptionLifecycle");
    expect(root).toContain("isAdminPath(pathname) && isSupabaseAdminRuntime");
  });

  it("does not construct a Convex client for Supabase-owned routes", () => {
    const root = readFileSync("src/components/root/RootApp.tsx", "utf8");
    const routeDecision = root.indexOf("const usesConvexRuntime");
    const clientSelection = root.indexOf(
      "const convex = usesConvexRuntime ? getConvexClient() : null;",
    );
    expect(routeDecision).toBeGreaterThan(-1);
    expect(clientSelection).toBeGreaterThan(routeDecision);
  });
});
