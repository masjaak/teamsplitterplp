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
vi.mock("./plp-supabase-admin", () => ({
  callSupabaseAdmin: mocks.supabaseAdmin,
  callSupabaseDevPortalAdmin: mocks.supabaseAdmin,
  isSupabaseAdminRuntime: (env: { VITE_PLP_RUNTIME_ENVIRONMENT?: string; VITE_PLP_BACKEND_SOURCE?: string; VITE_SUPABASE_URL?: string }) =>
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "production"
      ? env.VITE_PLP_BACKEND_SOURCE === "supabase_prod_core" && env.VITE_SUPABASE_URL === "https://suvtgnqkjbafvaqcnpes.supabase.co"
      : env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging" &&
        ["supabase_dev_admin", "supabase_dev_rooms", "supabase_dev_self"].includes(env.VITE_PLP_BACKEND_SOURCE ?? "") &&
        env.VITE_SUPABASE_URL === "https://rlbyswuwtbhssbicgeao.supabase.co",
}));
vi.mock("./admin-session", () => ({ setAdminLabel: mocks.setAdminLabel }));

import {
  createAdminInvite,
  getCurrentAdmin,
  getCurrentAdminAccess,
  getAdminToken,
  listAdmins,
  removeAdmin,
  getSupabaseAdminToken,
  loginAdminWithPassword,
  logoutAdmin,
  updateMyAdminProfile,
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

describe("canonical Supabase username/password admin session", () => {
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

  it("stores and revokes one Supabase admin session", async () => {
    await loginAdminWithPassword("admin", "password");
    expect(getAdminToken()).toBe("a".repeat(64));
    expect(getSupabaseAdminToken()).toBe("a".repeat(64));
    expect(mocks.supabaseAdmin).toHaveBeenCalledWith(
      expect.objectContaining({ VITE_PLP_RUNTIME_ENVIRONMENT: "staging" }),
      "loginAdmin",
      { username: "admin", password: "password" },
    );

    await logoutAdmin();
    expect(mocks.convexAction).not.toHaveBeenCalled();
    expect(mocks.convexMutation).not.toHaveBeenCalled();
    expect(mocks.supabaseAdmin).toHaveBeenCalledWith(expect.any(Object), "revokeAdminSession", {
      token: "a".repeat(64),
    });
    expect(getAdminToken()).toBeNull();
    expect(getSupabaseAdminToken()).toBeNull();
  });

  it("keeps the explicit local Convex runtime out of the Supabase admin path", async () => {
    vi.stubEnv("VITE_PLP_RUNTIME_ENVIRONMENT", "local");
    vi.stubEnv("VITE_PLP_BACKEND_SOURCE", "convex");
    vi.stubEnv("VITE_PLP_SUPABASE_PORTAL_STATUS", "false");
    await loginAdminWithPassword("admin", "password");
    expect(getAdminToken()).toBe("convex-admin-session-token");
    expect(getSupabaseAdminToken()).toBeNull();
    expect(mocks.supabaseAdmin).not.toHaveBeenCalled();
  });

  it("does not fall back to Convex when the Supabase admin login is rejected", async () => {
    mocks.convexAvailable = false;
    mocks.supabaseAdmin.mockRejectedValue(new Error("Akses admin ditolak."));
    await expect(loginAdminWithPassword("admin", "password")).rejects.toThrow(
      "Akses admin ditolak.",
    );
    expect(getSupabaseAdminToken()).toBeNull();
    expect(getAdminToken()).toBeNull();
    expect(mocks.convexAction).not.toHaveBeenCalled();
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

  it("uses one Supabase username/password session for the canonical Production admin", async () => {
    const token = "f".repeat(64);
    vi.stubEnv("VITE_PLP_RUNTIME_ENVIRONMENT", "production");
    vi.stubEnv("VITE_PLP_BACKEND_SOURCE", "supabase_prod_core");
    vi.stubEnv("VITE_PLP_SUPABASE_PORTAL_STATUS", "false");
    vi.stubEnv("VITE_PLP_SUPABASE_MEMBER_DATABASE", "false");
    vi.stubEnv("VITE_PLP_SUPABASE_MEMBER_SELF", "false");
    vi.stubEnv("VITE_PLP_SUPABASE_PROFILE_UPDATES", "false");
    vi.stubEnv("VITE_PLP_SUPABASE_ANALYTICS_EVENTS", "false");
    vi.stubEnv("VITE_PLP_SUPABASE_PUBLIC_REVIEWS", "false");
    vi.stubEnv("VITE_SUPABASE_URL", "https://suvtgnqkjbafvaqcnpes.supabase.co");
    mocks.supabaseAdmin.mockImplementation(async (_env, operation) => {
      if (operation === "loginAdmin") {
        return { token, expiresAt: Date.now() + 60_000, label: "Production Admin" };
      }
      if (operation === "getCurrentAdminAccess") {
        return { role: "superadmin", status: "active", permissions: [] };
      }
      if (operation === "getCurrentAdmin") {
        return { _id: "prod-admin", username: "prod-admin", label: "Production Admin" };
      }
      return null;
    });

    await expect(loginAdminWithPassword("prod-admin", "password")).resolves.toMatchObject({
      token,
      label: "Production Admin",
    });
    expect(getAdminToken()).toBe(token);
    expect(getSupabaseAdminToken()).toBe(token);
    await expect(getCurrentAdminAccess()).resolves.toMatchObject({ role: "superadmin" });
    await expect(getCurrentAdmin()).resolves.toMatchObject({ username: "prod-admin" });
    expect(mocks.convexAction).not.toHaveBeenCalled();
    expect(mocks.convexQuery).not.toHaveBeenCalled();

    await logoutAdmin();
    expect(mocks.convexMutation).not.toHaveBeenCalled();
    expect(mocks.supabaseAdmin).toHaveBeenCalledWith(
      expect.objectContaining({
        VITE_PLP_RUNTIME_ENVIRONMENT: "production",
        VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co",
      }),
      "revokeAdminSession",
      { token },
    );
  });

  it("routes authorized admin account CRUD through the authenticated Supabase session", async () => {
    const token = "e".repeat(64);
    mocks.supabaseAdmin.mockImplementation(async (_env, operation) => {
      if (operation === "loginAdmin") return { token, expiresAt: Date.now() + 60_000, label: "Admin" };
      if (operation === "createAdminInvite") {
        return { code: "PLP-ABCD-EFGH", expiresAt: Date.now() + 60_000, permissions: ["dashboard"] };
      }
      if (operation === "listAdmins") {
        return [{ _id: "admin-2", username: "admin-two", label: "Admin Two", createdAt: 1 }];
      }
      if (operation === "updateMyAdminProfile") {
        return { updated: true, username: "admin-renamed", displayName: "Admin Renamed" };
      }
      return null;
    });
    await loginAdminWithPassword("admin", "password");

    await expect(createAdminInvite(["dashboard"])).resolves.toMatchObject({
      code: "PLP-ABCD-EFGH",
      permissions: ["dashboard"],
    });
    await expect(listAdmins()).resolves.toMatchObject([{ username: "admin-two" }]);
    await expect(updateMyAdminProfile("admin-renamed", "Admin Renamed")).resolves.toMatchObject({
      updated: true,
    });
    await removeAdmin("admin-2");

    expect(mocks.supabaseAdmin.mock.calls.map(([, operation]) => operation)).toEqual([
      "loginAdmin",
      "createAdminInvite",
      "listAdmins",
      "updateMyAdminProfile",
      "deleteAdmin",
    ]);
    expect(mocks.convexAction).not.toHaveBeenCalled();
    expect(mocks.convexMutation).not.toHaveBeenCalled();
    expect(mocks.convexQuery).not.toHaveBeenCalled();
  });
});
