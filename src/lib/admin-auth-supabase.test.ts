import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  convexAction: vi.fn(),
  convexMutation: vi.fn(),
  supabaseAdmin: vi.fn(),
  setAdminLabel: vi.fn(),
}));

vi.mock("./convex", () => ({
  getConvexClient: () => ({ action: mocks.convexAction, mutation: mocks.convexMutation }),
  getConvexHttpClient: () => null,
}));
vi.mock("./plp-supabase-admin", () => ({ callSupabaseDevPortalAdmin: mocks.supabaseAdmin }));
vi.mock("./admin-session", () => ({ setAdminLabel: mocks.setAdminLabel }));

import {
  getAdminToken,
  getSupabaseAdminToken,
  loginAdminWithPassword,
  logoutAdmin,
} from "./admin-auth";

const storage = new Map<string, string>();
const sessionStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => { storage.set(key, value); },
  removeItem: (key: string) => { storage.delete(key); },
};

describe("staged dual admin session for portal settings", () => {
  beforeEach(() => {
    storage.clear();
    mocks.supabaseAdmin.mockClear();
    vi.stubGlobal("window", { sessionStorage, dispatchEvent: vi.fn() });
    vi.stubEnv("VITE_PLP_RUNTIME_ENVIRONMENT", "staging");
    vi.stubEnv("VITE_PLP_BACKEND_SOURCE", "supabase_dev_rooms");
    vi.stubEnv("VITE_PLP_SUPABASE_PORTAL_STATUS", "true");
    vi.stubEnv("VITE_SUPABASE_URL", "https://rlbyswuwtbhssbicgeao.supabase.co");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_testfixture");
    mocks.convexAction.mockResolvedValue({ token: "convex-admin-session-token", expiresAt: Date.now() + 60_000, label: "Admin" });
    mocks.convexMutation.mockResolvedValue(null);
    mocks.supabaseAdmin.mockImplementation(async (_env, operation) =>
      operation === "loginAdmin"
        ? { token: "a".repeat(64), expiresAt: Date.now() + 60_000 }
        : null,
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
    expect(mocks.supabaseAdmin).toHaveBeenCalledWith(
      expect.any(Object),
      "revokeAdminSession",
      { token: "a".repeat(64) },
    );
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
    await expect(loginAdminWithPassword("admin", "password")).rejects.toThrow("Convex login unavailable");
    expect(mocks.supabaseAdmin).toHaveBeenCalledWith(
      expect.any(Object),
      "revokeAdminSession",
      { token: "a".repeat(64) },
    );
    expect(getSupabaseAdminToken()).toBeNull();
  });
});
