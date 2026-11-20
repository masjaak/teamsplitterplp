import { describe, expect, it, vi } from "vitest";
import { callSupabaseDevPortalAdmin } from "./plp-supabase-admin";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_PORTAL_STATUS: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
};

describe("Supabase DEV portal admin edge adapter", () => {
  it("sends only the operation arguments and publishable key", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ result: { portalStatus: "maintenance" } }),
    })) as unknown as typeof fetch;
    const result = await callSupabaseDevPortalAdmin<{ portalStatus: string }>(
      env,
      "getSettings",
      {},
      fetcher,
    );
    expect(result).toEqual({ portalStatus: "maintenance" });
    const [url, init] = vi.mocked(fetcher).mock.calls[0];
    expect(String(url)).toBe("https://rlbyswuwtbhssbicgeao.supabase.co/functions/v1/plp-admin");
    expect(init?.headers).toEqual({
      apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      "Content-Type": "application/json",
      accept: "application/json",
    });
    expect(JSON.parse(String(init?.body))).toEqual({ operation: "getSettings", args: {} });
    expect(JSON.stringify(init)).not.toContain("service_role");
  });

  it("refuses unapproved runtimes before sending admin requests", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    await expect(
      callSupabaseDevPortalAdmin(
        { ...env, VITE_PLP_SUPABASE_PORTAL_STATUS: undefined },
        "getSettings",
        {},
        fetcher,
      ),
    ).rejects.toThrow(/not enabled/);
    await expect(
      callSupabaseDevPortalAdmin(
        { ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" },
        "getSettings",
        {},
        fetcher,
      ),
    ).rejects.toThrow(/not enabled/);
    expect(vi.mocked(fetcher)).not.toHaveBeenCalled();
  });

  it("preserves safe admin-session errors for the login gate", async () => {
    const fetcher = vi.fn(async () => ({
      ok: false,
      status: 403,
      json: async () => ({
        error: { code: "ADMIN_SESSION_INVALID", message: "Akses admin ditolak." },
      }),
    })) as unknown as typeof fetch;
    await expect(
      callSupabaseDevPortalAdmin(env, "setPortalStatus", { adminToken: "expired" }, fetcher),
    ).rejects.toMatchObject({ data: { code: "ADMIN_SESSION_INVALID" }, status: 403 });
  });

  it("allows member-database admin operations through the DEV-only edge gate", async () => {
    const memberAdminEnv = {
      ...env,
      VITE_PLP_SUPABASE_PORTAL_STATUS: "false",
      VITE_PLP_SUPABASE_MEMBER_DATABASE: "true",
    };
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ result: [{ _id: "claim-1" }] }),
    })) as unknown as typeof fetch;
    await expect(
      callSupabaseDevPortalAdmin(
        memberAdminEnv,
        "listPendingMemberClaims" as never,
        { adminToken: "a".repeat(64) },
        fetcher,
      ),
    ).resolves.toEqual([{ _id: "claim-1" }]);
    expect(vi.mocked(fetcher)).toHaveBeenCalledOnce();
    await expect(
      callSupabaseDevPortalAdmin(
        { ...memberAdminEnv, VITE_PLP_SUPABASE_MEMBER_DATABASE: undefined },
        "listPendingMemberClaims" as never,
        { adminToken: "a".repeat(64) },
        fetcher,
      ),
    ).rejects.toThrow(/not enabled/);
    expect(vi.mocked(fetcher)).toHaveBeenCalledOnce();
  });
});
