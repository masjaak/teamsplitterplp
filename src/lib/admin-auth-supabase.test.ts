import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  convexAction: vi.fn(),
  convexMutation: vi.fn(),
  convexQuery: vi.fn(),
  convexAvailable: true,
  supabaseAdmin: vi.fn(),
  setAdminLabel: vi.fn(),
}));

vi.mock("./convex", () => ({
  getConvexClient: () =>
    mocks.convexAvailable
      ? { action: mocks.convexAction, mutation: mocks.convexMutation, query: mocks.convexQuery }
      : null,
  getConvexHttpClient: () => null,
}));
vi.mock("./plp-supabase-admin", () => ({ callSupabaseDevPortalAdmin: mocks.supabaseAdmin }));
vi.mock("./admin-session", () => ({ setAdminLabel: mocks.setAdminLabel }));

import {
  getCurrentAdmin,
  getCurrentAdminAccess,
  getAdminToken,
  getSupabaseAdminToken,
  loginAdminWithPassword,
  logoutAdmin,
} from "./admin-auth";

const storage = new Map<string, string>();
const sessionStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => {
    storage.set(key, value);
  },
  removeItem: (key: string) => {
    storage.delete(key);
  },
};

describe("staged dual admin session for portal settings", () => {
  beforeEach(() => {
    storage.clear();
    mocks.convexAvailable = true;
    mocks.convexAction.mockReset();
    mocks.convexMutation.mockReset();
    mocks.convexQuery.mockReset();
    mocks.supabaseAdmin.mockClear();
    vi.stubGlobal("window", { sessionStorage, dispatchEvent: vi.fn() });
    vi.stubEnv("VITE_PLP_RUNTIME_ENVIRONMENT", "staging");
    vi.stubEnv("VITE_PLP_BACKEND_SOURCE", "supabase_dev_rooms");
    vi.stubEnv("VITE_PLP_SUPABASE_PORTAL_STATUS", "true");
    vi.stubEnv("VITE_PLP_SUPABASE_MEMBER_DATABASE", "false");
    vi.stubEnv("VITE_PLP_SUPABASE_MEMBER_SELF", "false");
    vi.stubEnv("VITE_PLP_SUPABASE_PROFILE_UPDATES", "false");
    vi.stubEnv("VITE_PLP_SUPABASE_ANALYTICS_EVENTS", "false");
    vi.stubEnv("VITE_SUPABASE_URL", "https://rlbyswuwtbhssbicgeao.supabase.co");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_testfixture");
    mocks.convexAction.mockResolvedValue({
      token: "convex-admin-session-token",
      expiresAt: Date.now() + 60_000,
      label: "Admin",
    });
    mocks.convexMutation.mockResolvedValue(null);
    mocks.supabaseAdmin.mockImplementation(async (_env, operation) =>
      operation === "loginAdmin" ? { token: "a".repeat(64), expiresAt: Date.now() + 60_000 } : null,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("stores both sessions and revokes both on logout", async () => {
    await loginAdminWithPassword("admin", "password");
    expect(getAdminToken()).toBe("convex-admin-session-token");
    expect(getSupabaseAdminToken()).toBe("a".repeat(64));
    expect(mocks.supabaseAdmin).toHaveBeenCalledWith(
      expect.objectContaining({ VITE_PLP_RUNTIME_ENVIRONMENT: "staging" }),
      "loginAdmin",
      { username: "admin", password: "password" },
    );

    await logoutAdmin();
    expect(mocks.convexMutation).toHaveBeenCalledOnce();
    expect(mocks.supabaseAdmin).toHaveBeenCalledWith(expect.any(Object), "revokeAdminSession", {
      token: "a".repeat(64),
    });
    expect(getAdminToken()).toBeNull();
    expect(getSupabaseAdminToken()).toBeNull();
  });

  it("keeps existing Convex-only login when portal migration is disabled", async () => {
    vi.stubEnv("VITE_PLP_SUPABASE_PORTAL_STATUS", "false");
    await loginAdminWithPassword("admin", "password");
    expect(getAdminToken()).toBe("convex-admin-session-token");
    expect(getSupabaseAdminToken()).toBeNull();
    expect(mocks.supabaseAdmin).not.toHaveBeenCalled();
  });

  it("revokes the Supabase session if the Convex login fails", async () => {
    mocks.convexAction.mockRejectedValue(new Error("Convex login unavailable"));
    await expect(loginAdminWithPassword("admin", "password")).rejects.toThrow(
      "Convex login unavailable",
    );
    expect(mocks.supabaseAdmin).toHaveBeenCalledWith(expect.any(Object), "revokeAdminSession", {
      token: "a".repeat(64),
    });
    expect(getSupabaseAdminToken()).toBeNull();
  });

  it("logs in and reads admin access through Supabase when Convex is unavailable", async () => {
    vi.stubEnv("VITE_PLP_SUPABASE_PORTAL_STATUS", "false");
    vi.stubEnv("VITE_PLP_SUPABASE_MEMBER_DATABASE", "true");
    mocks.convexAvailable = false;
    mocks.supabaseAdmin.mockImplementation(async (_env, operation) => {
      if (operation === "loginAdmin")
        return { token: "b".repeat(64), expiresAt: Date.now() + 60_000, label: "Member Admin" };
      if (operation === "getCurrentAdminAccess")
        return { role: "admin", status: "active", permissions: ["member_database"] };
      if (operation === "getCurrentAdmin")
        return { _id: "admin-1", username: "member-admin", label: "Member Admin" };
      return null;
    });

    await expect(loginAdminWithPassword("member-admin", "password")).resolves.toMatchObject({
      token: "b".repeat(64),
      label: "Member Admin",
    });
    expect(getAdminToken()).toBe("b".repeat(64));
    expect(getSupabaseAdminToken()).toBe("b".repeat(64));
    expect(mocks.convexAction).not.toHaveBeenCalled();

    await expect(getCurrentAdminAccess()).resolves.toEqual({
      role: "admin",
      status: "active",
      permissions: ["member_database"],
    });
    await expect(getCurrentAdmin()).resolves.toEqual({
      _id: "admin-1",
      username: "member-admin",
      label: "Member Admin",
    });
    expect(mocks.supabaseAdmin).toHaveBeenCalledWith(
      expect.objectContaining({ VITE_PLP_SUPABASE_MEMBER_DATABASE: "true" }),
      "getCurrentAdminAccess",
      { adminToken: "b".repeat(64) },
    );

    await logoutAdmin();
    expect(mocks.supabaseAdmin).toHaveBeenCalledWith(expect.any(Object), "revokeAdminSession", {
      token: "b".repeat(64),
    });
  });

  it("uses the profile-review Supabase session when Convex is unavailable", async () => {
    vi.stubEnv("VITE_PLP_SUPABASE_PORTAL_STATUS", "false");
    vi.stubEnv("VITE_PLP_SUPABASE_MEMBER_SELF", "true");
    vi.stubEnv("VITE_PLP_SUPABASE_PROFILE_UPDATES", "true");
    mocks.convexAvailable = false;
    mocks.supabaseAdmin.mockImplementation(async (_env, operation) => {
      if (operation === "loginAdmin")
        return { token: "c".repeat(64), expiresAt: Date.now() + 60_000, label: "Review Admin" };
      if (operation === "getCurrentAdminAccess")
        return { role: "admin", status: "active", permissions: ["member_review"] };
      if (operation === "getCurrentAdmin")
        return { _id: "admin-review", username: "review-admin", label: "Review Admin" };
      return null;
    });

    await expect(loginAdminWithPassword("review-admin", "password")).resolves.toMatchObject({
      token: "c".repeat(64),
      label: "Review Admin",
    });
    await expect(getCurrentAdminAccess()).resolves.toMatchObject({
      role: "admin",
      permissions: ["member_review"],
    });
    expect(mocks.convexAction).not.toHaveBeenCalled();
    expect(mocks.supabaseAdmin).toHaveBeenCalledWith(
      expect.objectContaining({ VITE_PLP_SUPABASE_PROFILE_UPDATES: "true" }),
      "getCurrentAdminAccess",
      { adminToken: "c".repeat(64) },
    );
    await logoutAdmin();
  });

  it("uses the dashboard-scoped Supabase session for the DEV analytics slice", async () => {
    vi.stubEnv("VITE_PLP_SUPABASE_PORTAL_STATUS", "false");
    vi.stubEnv("VITE_PLP_SUPABASE_ANALYTICS_EVENTS", "true");
    mocks.convexAvailable = false;
    mocks.supabaseAdmin.mockImplementation(async (_env, operation) => {
      if (operation === "loginAdmin")
        return { token: "d".repeat(64), expiresAt: Date.now() + 60_000, label: "Dashboard Admin" };
      if (operation === "getCurrentAdminAccess")
        return { role: "admin", status: "active", permissions: ["dashboard"] };
      return null;
    });

    await expect(loginAdminWithPassword("dashboard-admin", "password")).resolves.toMatchObject({
      token: "d".repeat(64),
      label: "Dashboard Admin",
    });
    await expect(getCurrentAdminAccess()).resolves.toEqual({
      role: "admin",
      status: "active",
      permissions: ["dashboard"],
    });
    expect(getAdminToken()).toBe("d".repeat(64));
    expect(getSupabaseAdminToken()).toBe("d".repeat(64));
    expect(mocks.convexAction).not.toHaveBeenCalled();
    await logoutAdmin();
  });
});
