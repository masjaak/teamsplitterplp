import { afterEach, describe, expect, it, vi } from "vitest";
const realtime = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: realtime.createClient }));
import {
  callSupabaseAdmin,
  callSupabaseDevPortalAdmin,
  isSupabaseAdminShellRuntime,
  isSupabaseReadyAdminPath,
  isSupabaseAdminRuntime,
  subscribeToSupabaseDevProfileUpdateAdminSignal,
} from "./plp-supabase-admin";
import {
  getSupabaseDevAdminAnalyticsStats,
  subscribeToSupabaseDevAdminAnalyticsSignal,
} from "./plp-supabase-admin-analytics";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_PORTAL_STATUS: "true",
  VITE_PLP_SUPABASE_MEMBER_SELF: "true",
  VITE_PLP_SUPABASE_PROFILE_UPDATES: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
};

describe("canonical Admin Supabase runtime", () => {
  it("keeps Vercel Neon Admin routes off the Supabase Admin function", () => {
    const neon = {
      ...env,
      VITE_PLP_RUNTIME_ENVIRONMENT: "production",
      VITE_PLP_BACKEND_SOURCE: "vercel_neon",
      VITE_PLP_RUNTIME_URL: "/api/plp-runtime",
      VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co",
    };

    expect(isSupabaseAdminRuntime(neon)).toBe(false);
    expect(isSupabaseAdminShellRuntime(neon, "/admin")).toBe(false);
  });

  it("mounts every canonical admin path on DEV and PROD Supabase runtimes, never recovery", () => {
    const production = {
      ...env,
      VITE_PLP_RUNTIME_ENVIRONMENT: "production",
      VITE_PLP_BACKEND_SOURCE: "supabase_prod_core",
      VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co",
    };
    for (const runtime of [env, production]) {
      expect(isSupabaseAdminShellRuntime(runtime, "/admin")).toBe(true);
      expect(isSupabaseAdminShellRuntime(runtime, "/admin/merch")).toBe(true);
      expect(isSupabaseAdminShellRuntime(runtime, "/admin/recovery")).toBe(false);
      expect(isSupabaseAdminShellRuntime(runtime, "/administrator")).toBe(false);
      expect(isSupabaseAdminShellRuntime(runtime, "/")).toBe(false);
    }
    // Mismatched project bindings stay off the Supabase shell.
    expect(
      isSupabaseAdminShellRuntime(
        { ...env, VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co" },
        "/admin",
      ),
    ).toBe(false);
    expect(
      isSupabaseAdminShellRuntime(
        { ...production, VITE_SUPABASE_URL: env.VITE_SUPABASE_URL },
        "/admin",
      ),
    ).toBe(false);
  });

  it("lists only migrated admin modules as Supabase-ready", () => {
    expect(isSupabaseReadyAdminPath("/admin")).toBe(true);
    expect(isSupabaseReadyAdminPath("/admin/team-management")).toBe(true);
    expect(isSupabaseReadyAdminPath("/admin/tournaments/rooms")).toBe(false);
  });

  it("pins production username/password calls to the PROD Edge Function and public key", async () => {
    const production = {
      VITE_PLP_RUNTIME_ENVIRONMENT: "production",
      VITE_PLP_BACKEND_SOURCE: "supabase_prod_core",
      VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_production_fixture",
    };
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ result: { token: "a".repeat(64), expiresAt: 123, label: "Admin" } }),
    })) as unknown as typeof fetch;

    expect(isSupabaseAdminRuntime(production)).toBe(true);
    await expect(
      callSupabaseAdmin(
        production,
        "loginAdmin",
        { username: "admin", password: "secret" },
        fetcher,
      ),
    ).resolves.toMatchObject({ token: "a".repeat(64), label: "Admin" });
    expect(fetcher).toHaveBeenCalledWith(
      "https://suvtgnqkjbafvaqcnpes.supabase.co/functions/v1/plp-admin",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ apikey: production.VITE_SUPABASE_PUBLISHABLE_KEY }),
        body: JSON.stringify({
          operation: "loginAdmin",
          args: { username: "admin", password: "secret" },
        }),
      }),
    );
    expect(JSON.stringify(vi.mocked(fetcher).mock.calls)).not.toContain("service_role");
  });

  it("rejects a cross-environment Supabase URL before making a request", async () => {
    const production = {
      VITE_PLP_RUNTIME_ENVIRONMENT: "production",
      VITE_PLP_BACKEND_SOURCE: "supabase_prod_core",
      VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_production_fixture",
    };
    const fetcher = vi.fn();
    expect(isSupabaseAdminRuntime(production)).toBe(false);
    await expect(callSupabaseAdmin(production, "loginAdmin", {}, fetcher)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("Supabase DEV portal admin edge adapter", () => {
  afterEach(() => realtime.createClient.mockReset());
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

  it("allows profile-update admin operations only with the owner-profile flag", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ result: { rows: [], totalMatched: 0 } }),
    })) as unknown as typeof fetch;
    const profileAdminEnv = { ...env, VITE_PLP_SUPABASE_PORTAL_STATUS: "false" };
    await expect(
      callSupabaseDevPortalAdmin(
        profileAdminEnv,
        "listPendingProfileUpdateRequests",
        { adminToken: "a".repeat(64), limit: 25 },
        fetcher,
      ),
    ).resolves.toMatchObject({ totalMatched: 0 });
    expect(vi.mocked(fetcher)).toHaveBeenCalledOnce();
    await expect(
      callSupabaseDevPortalAdmin(
        { ...profileAdminEnv, VITE_PLP_SUPABASE_PROFILE_UPDATES: undefined },
        "listPendingProfileUpdateRequests",
        { adminToken: "a".repeat(64) },
        fetcher,
      ),
    ).rejects.toThrow(/not enabled/);
    expect(vi.mocked(fetcher)).toHaveBeenCalledOnce();
  });

  it("allows the analytics read only with the staging analytics flag", async () => {
    const analyticsEnv = {
      ...env,
      VITE_PLP_SUPABASE_PORTAL_STATUS: "false",
      VITE_PLP_SUPABASE_MEMBER_SELF: undefined,
      VITE_PLP_SUPABASE_PROFILE_UPDATES: undefined,
      VITE_PLP_SUPABASE_ANALYTICS_EVENTS: "true",
    };
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ result: { complete: true, landingViews: {}, appOpens: {} } }),
    })) as unknown as typeof fetch;
    await expect(
      callSupabaseDevPortalAdmin(
        analyticsEnv,
        "getAdminAnalyticsStats",
        { adminToken: "a".repeat(64) },
        fetcher,
      ),
    ).resolves.toMatchObject({ complete: true });
    await expect(
      callSupabaseDevPortalAdmin(
        { ...analyticsEnv, VITE_PLP_SUPABASE_ANALYTICS_EVENTS: undefined },
        "getAdminAnalyticsStats",
        { adminToken: "a".repeat(64) },
        fetcher,
      ),
    ).rejects.toThrow(/not enabled/);
    expect(vi.mocked(fetcher)).toHaveBeenCalledOnce();
  });

  it("subscribes to the non-sensitive analytics invalidation signal and cleans up", async () => {
    const removeChannel = vi.fn();
    const subscribe = vi.fn();
    const on = vi.fn(() => ({ subscribe }));
    const channel = vi.fn(() => ({ on }));
    realtime.createClient.mockReturnValue({ channel, removeChannel });
    const analyticsEnv = {
      ...env,
      VITE_PLP_SUPABASE_PORTAL_STATUS: "false",
      VITE_PLP_SUPABASE_MEMBER_SELF: undefined,
      VITE_PLP_SUPABASE_PROFILE_UPDATES: undefined,
      VITE_PLP_SUPABASE_ANALYTICS_EVENTS: "true",
    };
    const cleanup = subscribeToSupabaseDevAdminAnalyticsSignal(analyticsEnv, vi.fn());
    await vi.dynamicImportSettled();
    expect(on).toHaveBeenCalledWith(
      "postgres_changes",
      expect.objectContaining({
        event: "UPDATE",
        schema: "public",
        table: "plp_admin_analytics_signal_v1",
      }),
      expect.any(Function),
    );
    cleanup?.();
    expect(removeChannel).toHaveBeenCalledOnce();
  });

  it("validates the admin analytics contract before rendering values", async () => {
    const analyticsEnv = {
      ...env,
      VITE_PLP_SUPABASE_ANALYTICS_EVENTS: "true",
    };
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        result: {
          complete: false,
          capturedAt: null,
          recentCapped: false,
          landingViews: { total: null, today: 2, last7d: 3, trend7d: [0, 0, 0, 0, 0, 1, 2] },
          appOpens: {
            total: null,
            last24h: 4,
            activeUsersLast24h: 2,
            trend7d: [0, 0, 0, 0, 0, 2, 2],
          },
        },
      }),
    })) as unknown as typeof fetch;
    await expect(
      getSupabaseDevAdminAnalyticsStats(analyticsEnv, "a".repeat(64), fetcher),
    ).resolves.toMatchObject({ complete: false, landingViews: { today: 2 } });

    const extraField = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        result: {
          complete: false,
          capturedAt: null,
          recentCapped: false,
          privateEventRows: [],
          landingViews: { total: null, today: 2, last7d: 3, trend7d: [0, 0, 0, 0, 0, 1, 2] },
          appOpens: {
            total: null,
            last24h: 4,
            activeUsersLast24h: 2,
            trend7d: [0, 0, 0, 0, 0, 2, 2],
          },
        },
      }),
    })) as unknown as typeof fetch;
    await expect(
      getSupabaseDevAdminAnalyticsStats(analyticsEnv, "a".repeat(64), extraField),
    ).rejects.toThrow();
  });

  it("subscribes to the public version-only admin signal and cleans up", async () => {
    const removeChannel = vi.fn();
    const subscribe = vi.fn();
    const on = vi.fn(() => ({ subscribe }));
    const channel = vi.fn(() => ({ on }));
    realtime.createClient.mockReturnValue({ channel, removeChannel });
    const onChange = vi.fn();
    const cleanup = subscribeToSupabaseDevProfileUpdateAdminSignal(env, onChange);
    await vi.dynamicImportSettled();
    expect(realtime.createClient).toHaveBeenCalledWith(
      env.VITE_SUPABASE_URL,
      env.VITE_SUPABASE_PUBLISHABLE_KEY,
      expect.any(Object),
    );
    expect(on).toHaveBeenCalledWith(
      "postgres_changes",
      expect.objectContaining({
        schema: "public",
        table: "plp_profile_update_admin_signal_v1",
        filter: "singleton=eq.true",
      }),
      onChange,
    );
    cleanup?.();
    expect(removeChannel).toHaveBeenCalledOnce();
  });

  it("routes profile-update operations only through the flagged DEV endpoint", async () => {
    const profileAdminEnv = {
      ...env,
      VITE_PLP_SUPABASE_PORTAL_STATUS: "false",
      VITE_PLP_SUPABASE_PROFILE_UPDATES: "true",
      VITE_PLP_SUPABASE_MEMBER_SELF: "true",
    };
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        result: { rows: [], totalMatched: 0, hasMore: false, nextCursor: null },
      }),
    })) as unknown as typeof fetch;
    await expect(
      callSupabaseDevPortalAdmin(
        profileAdminEnv,
        "listPendingProfileUpdateRequests",
        { adminToken: "a".repeat(64), limit: 25 },
        fetcher,
      ),
    ).resolves.toMatchObject({ totalMatched: 0 });
    expect(vi.mocked(fetcher)).toHaveBeenCalledOnce();
    await expect(
      callSupabaseDevPortalAdmin(
        { ...profileAdminEnv, VITE_PLP_SUPABASE_PROFILE_UPDATES: undefined },
        "listPendingProfileUpdateRequests",
        { adminToken: "a".repeat(64) },
        fetcher,
      ),
    ).rejects.toThrow(/not enabled/);
    expect(vi.mocked(fetcher)).toHaveBeenCalledOnce();
  });

  it("subscribes admins only to the public version signal and removes the channel", async () => {
    const removeChannel = vi.fn();
    const subscribe = vi.fn();
    const on = vi.fn(() => ({ subscribe }));
    const channel = vi.fn(() => ({ on }));
    realtime.createClient.mockReturnValue({ channel, removeChannel });
    const onChange = vi.fn();
    const profileAdminEnv = {
      ...env,
      VITE_PLP_SUPABASE_PROFILE_UPDATES: "true",
      VITE_PLP_SUPABASE_MEMBER_SELF: "true",
    };
    const cleanup = subscribeToSupabaseDevProfileUpdateAdminSignal(profileAdminEnv, onChange);
    await vi.dynamicImportSettled();
    expect(realtime.createClient).toHaveBeenCalledWith(
      env.VITE_SUPABASE_URL,
      env.VITE_SUPABASE_PUBLISHABLE_KEY,
      expect.any(Object),
    );
    expect(on).toHaveBeenCalledWith(
      "postgres_changes",
      expect.objectContaining({
        event: "UPDATE",
        schema: "public",
        table: "plp_profile_update_admin_signal_v1",
      }),
      onChange,
    );
    cleanup?.();
    expect(removeChannel).toHaveBeenCalledOnce();
  });
});
