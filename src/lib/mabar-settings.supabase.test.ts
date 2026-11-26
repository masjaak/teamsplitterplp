import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({ call: vi.fn(), convex: vi.fn(), adminMutation: vi.fn() }));
vi.mock("./convex", () => ({
  getConvexClient: harness.convex,
  getConvexHttpClient: harness.convex,
}));
vi.mock("./admin-auth", () => ({
  adminMutation: harness.adminMutation,
  getAdminToken: () => "admin-token",
}));
vi.mock("./plp-supabase-admin", () => ({
  isSupabaseAdminRuntime: () => true,
  callSupabaseAdmin: harness.call,
}));

import {
  fetchMabarSettings,
  fetchMabarSettingsHttp,
  setPortalStatus,
  updateMabarSettings,
} from "./mabar-settings";

const row = {
  _id: "mabar1",
  registrationStatus: "Closed",
  maxPlayers: 40,
  registrationDeadline: "20.50 WIB",
  matchTime: "21.00 WIB",
  closedMessage: "",
  createdAt: 1,
  updatedAt: 2,
};

beforeEach(() => {
  harness.call.mockReset();
  harness.convex.mockReset();
  harness.adminMutation.mockReset();
});

describe("mabar settings on the Supabase runtime", () => {
  it("reads the persisted row through plp-admin without Convex", async () => {
    harness.call.mockResolvedValue(row);
    for (const read of [fetchMabarSettings, fetchMabarSettingsHttp]) {
      const settings = await read();
      expect(settings).toMatchObject({ id: "mabar1", form_status: "Closed", max_players: 40 });
    }
    expect(harness.call).toHaveBeenCalledWith(expect.anything(), "getSettings", {});
    expect(harness.convex).not.toHaveBeenCalled();
  });

  it("creates the default row only when none exists, then reads it back", async () => {
    harness.call
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("mabar1")
      .mockResolvedValueOnce(row);
    await expect(fetchMabarSettings()).resolves.toMatchObject({ id: "mabar1" });
    expect(harness.call.mock.calls.map((call) => call[1])).toEqual([
      "getSettings",
      "ensureDefaultSettings",
      "getSettings",
    ]);
  });

  it("saves the camelCase patch with the admin token", async () => {
    await updateMabarSettings("mabar1", {
      max_players: 30,
      form_status: "Open",
      session_title: "ignored",
    });
    expect(harness.call).toHaveBeenCalledWith(expect.anything(), "saveSettings", {
      adminToken: "admin-token",
      id: "mabar1",
      patch: { maxPlayers: 30, registrationStatus: "Open" },
    });
    expect(harness.adminMutation).not.toHaveBeenCalled();
  });

  it("sets portal status through plp-admin", async () => {
    await setPortalStatus({
      id: "mabar1",
      status: "maintenance",
      message: "Tutup",
      subtext: "Sebentar",
    });
    expect(harness.call).toHaveBeenCalledWith(expect.anything(), "setPortalStatus", {
      adminToken: "admin-token",
      id: "mabar1",
      status: "maintenance",
      message: "Tutup",
      subtext: "Sebentar",
    });
  });
});
