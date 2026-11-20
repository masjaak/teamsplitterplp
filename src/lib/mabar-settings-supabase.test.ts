import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminMutation: vi.fn(),
  getSupabaseAdminToken: vi.fn(),
  callSupabaseDevPortalAdmin: vi.fn(),
}));

vi.mock("./convex", () => ({ getConvexClient: () => null, getConvexHttpClient: () => null }));
vi.mock("./admin-auth", () => ({
  AdminSessionExpiredError: class AdminSessionExpiredError extends Error {},
  adminMutation: mocks.adminMutation,
  getSupabaseAdminToken: mocks.getSupabaseAdminToken,
}));
vi.mock("./plp-supabase-admin", () => ({ callSupabaseDevPortalAdmin: mocks.callSupabaseDevPortalAdmin }));

import { AdminSessionExpiredError } from "./admin-auth";
import { setPortalStatus } from "./mabar-settings";

describe("portal status writer selection", () => {
  afterEach(() => vi.unstubAllEnvs());

  beforeEach(() => {
    vi.stubEnv("VITE_PLP_RUNTIME_ENVIRONMENT", "staging");
    vi.stubEnv("VITE_PLP_BACKEND_SOURCE", "supabase_dev_rooms");
    vi.stubEnv("VITE_PLP_SUPABASE_PORTAL_STATUS", "true");
    vi.stubEnv("VITE_SUPABASE_URL", "https://rlbyswuwtbhssbicgeao.supabase.co");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_testfixture");
    mocks.adminMutation.mockReset();
    mocks.getSupabaseAdminToken.mockReset().mockReturnValue("a".repeat(64));
    mocks.callSupabaseDevPortalAdmin.mockReset().mockResolvedValue(null);
  });

  it("writes through plp-admin only when the protected portal flag is on", async () => {
    await setPortalStatus({ id: "settings-1", status: "maintenance", message: "Pause" });
    expect(mocks.callSupabaseDevPortalAdmin).toHaveBeenCalledWith(
      expect.objectContaining({ VITE_PLP_RUNTIME_ENVIRONMENT: "staging" }),
      "setPortalStatus",
      { adminToken: "a".repeat(64), id: "settings-1", status: "maintenance", message: "Pause", subtext: undefined },
    );
    expect(mocks.adminMutation).not.toHaveBeenCalled();
  });

  it("fails closed when the Supabase admin session is missing", async () => {
    mocks.getSupabaseAdminToken.mockReturnValue(null);
    await expect(setPortalStatus({ id: "settings-1", status: "open" }))
      .rejects.toBeInstanceOf(AdminSessionExpiredError);
    expect(mocks.callSupabaseDevPortalAdmin).not.toHaveBeenCalled();
  });

  it("keeps Convex as the default writer outside the explicit portal flag", async () => {
    vi.stubEnv("VITE_PLP_SUPABASE_PORTAL_STATUS", "false");
    await setPortalStatus({ id: "settings-1", status: "open" });
    expect(mocks.adminMutation).toHaveBeenCalledOnce();
    expect(mocks.callSupabaseDevPortalAdmin).not.toHaveBeenCalled();
  });
});
