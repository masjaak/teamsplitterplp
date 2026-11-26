// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({ call: vi.fn() }));

vi.mock("@/lib/plp-supabase-admin-recovery", () => ({
  callRecoveryAdmin: harness.call,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("DEV portal settings recovery", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_PLP_RUNTIME_ENVIRONMENT", "staging");
    vi.stubEnv("VITE_PLP_BACKEND_SOURCE", "supabase_dev_admin");
    vi.stubEnv("VITE_SUPABASE_URL", "https://rlbyswuwtbhssbicgeao.supabase.co");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_synthetic_test_only");
  });

  it("loads portal settings and persists a maintenance update with the session token", async () => {
    let portalStatus = "open";
    harness.call.mockImplementation(async (_env: unknown, operation: string, args: unknown) => {
      if (operation === "getSettings") {
        return {
          _id: "synthetic-settings-id",
          portalStatus,
          portalMessage: "Current message",
          portalSubtext: "Current subtext",
        };
      }
      if (operation === "setPortalStatus") {
        portalStatus = (args as { status: string }).status;
        return null;
      }
      throw new Error("Unexpected operation: " + operation);
    });
    const adminToken = "synthetic-admin-session-token-0000000000000000";
    const { PortalSettingsRecoverySection } = await import("./PortalSettingsRecoverySection");

    render(<PortalSettingsRecoverySection adminToken={adminToken} />);

    expect(await screen.findByText("Status: Open")).not.toBeNull();
    fireEvent.change(screen.getByLabelText("Pesan maintenance"), {
      target: { value: "Pengumuman maintenance" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tutup Portal" }));

    await waitFor(() =>
      expect(harness.call).toHaveBeenCalledWith(expect.anything(), "setPortalStatus", {
        adminToken,
        id: "synthetic-settings-id",
        status: "maintenance",
        message: "Pengumuman maintenance",
        subtext: "Current subtext",
      }),
    );
    expect(await screen.findByText("Status: Maintenance")).not.toBeNull();
  });
});
