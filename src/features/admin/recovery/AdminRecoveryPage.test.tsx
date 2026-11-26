// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({ call: vi.fn(), config: vi.fn() }));

vi.mock("@/lib/plp-supabase-admin-recovery", () => ({
  callRecoveryAdmin: harness.call,
  recoveryConfig: harness.config,
}));

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Supabase production admin recovery", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_PLP_RUNTIME_ENVIRONMENT", "production");
    vi.stubEnv("VITE_PLP_BACKEND_SOURCE", "supabase_prod_core");
    vi.stubEnv("VITE_SUPABASE_URL", "https://suvtgnqkjbafvaqcnpes.supabase.co");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_synthetic_test_only");
    harness.config.mockReturnValue({
      endpoint: "https://suvtgnqkjbafvaqcnpes.supabase.co/functions/v1/plp-admin",
      key: "sb_publishable_synthetic_test_only",
    });
    harness.call.mockImplementation(async (_env: unknown, operation: string) => {
      if (operation === "getCurrentAdminAccess") {
        return { status: "active", role: "admin", permissions: ["member_review"] };
      }
      if (operation === "listPendingProfileUpdateRequests") {
        return {
          rows: [
            {
              requestId: "synthetic-request",
              profileId: "synthetic-profile",
              profile: { displayName: "Synthetic profile" },
              changedFields: ["displayName"],
              currentSnapshot: { displayName: "Before" },
              proposedChanges: { displayName: "After" },
            },
          ],
          totalMatched: 1,
          hasMore: false,
          nextCursor: null,
        };
      }
      if (operation === "listMemberVerificationQueue") {
        return {
          rows: [],
          totalMatched: 0,
          hasMore: false,
          nextCursor: null,
          readOnly: true,
          approvalEnabled: false,
          sourceSnapshotDate: "2026-11-22",
        };
      }
      if (operation === "listPendingMemberClaims") {
        throw new Error("Member claims must remain disabled in this production slice.");
      }
      throw new Error("Unexpected operation: " + operation);
    });
  });

  it("loads profile update requests in production without enabling member claims", async () => {
    window.sessionStorage.setItem(
      "plp:prod:admin-recovery-session:v1",
      JSON.stringify({
        token: "synthetic-admin-session-token-0000000000000000",
        expiresAt: Date.now() + 60_000,
        label: "Synthetic admin",
      }),
    );
    const { AdminRecoveryPage } = await import("./AdminRecoveryPage");

    render(<AdminRecoveryPage />);

    expect(
      await screen.findByRole("heading", { name: "Profile updates yang menunggu review" }),
    ).not.toBeNull();
    expect(await screen.findByText("Synthetic profile")).not.toBeNull();
    await waitFor(() =>
      expect(harness.call).toHaveBeenCalledWith(
        expect.anything(),
        "listPendingProfileUpdateRequests",
        expect.objectContaining({
          adminToken: "synthetic-admin-session-token-0000000000000000",
          limit: 25,
        }),
      ),
    );
    expect(harness.call).not.toHaveBeenCalledWith(
      expect.anything(),
      "listPendingMemberClaims",
      expect.anything(),
    );
    expect(screen.queryByRole("heading", { name: "Member claims" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Portal global" })).toBeNull();
    expect(harness.call).not.toHaveBeenCalledWith(
      expect.anything(),
      "getSettings",
      expect.anything(),
    );
  });

  it.each([
    { button: "Approve", decision: "approved" },
    { button: "Reject", decision: "rejected" },
  ] as const)(
    "sends the $decision profile-update decision through the admin operation",
    async ({ button, decision }) => {
      const adminToken = "synthetic-admin-session-token-0000000000000000";
      vi.stubGlobal(
        "confirm",
        vi.fn(() => true),
      );
      window.sessionStorage.setItem(
        "plp:prod:admin-recovery-session:v1",
        JSON.stringify({ token: adminToken, expiresAt: Date.now() + 60_000 }),
      );
      const { AdminRecoveryPage } = await import("./AdminRecoveryPage");

      render(<AdminRecoveryPage />);
      fireEvent.click(await screen.findByRole("button", { name: button }));

      await waitFor(() =>
        expect(harness.call).toHaveBeenCalledWith(expect.anything(), "reviewProfileUpdateRequest", {
          adminToken,
          requestId: "synthetic-request",
          decision,
        }),
      );
      expect(window.confirm).toHaveBeenCalled();
    },
  );

  it("keeps the member review queue visible when the profile-update endpoint is unavailable", async () => {
    harness.call.mockImplementation(async (_env: unknown, operation: string) => {
      if (operation === "getCurrentAdminAccess") {
        return { status: "active", role: "admin", permissions: ["member_review"] };
      }
      if (operation === "listMemberVerificationQueue") {
        return {
          rows: [
            {
              profileId: "synthetic-queue-profile",
              displayName: "Synthetic queue member",
              nickname: "synthetic",
              mainRole: "EXP",
              currentRank: "Mythic",
              memberStatus: "needs_review",
              moderationStatus: null,
              updatedAt: 1,
              requiresLiveSourceReconciliation: false,
              canManualApprove: false,
            },
          ],
          totalMatched: 1,
          hasMore: false,
          nextCursor: null,
          readOnly: true,
          approvalEnabled: false,
          sourceSnapshotDate: "2026-11-22",
        };
      }
      if (operation === "listPendingProfileUpdateRequests") {
        throw new Error("Layanan admin belum tersedia (HTTP 503).");
      }
      throw new Error("Unexpected operation: " + operation);
    });
    window.sessionStorage.setItem(
      "plp:prod:admin-recovery-session:v1",
      JSON.stringify({
        token: "synthetic-admin-session-token-0000000000000000",
        expiresAt: Date.now() + 60_000,
        label: "Synthetic admin",
      }),
    );
    const { AdminRecoveryPage } = await import("./AdminRecoveryPage");

    render(<AdminRecoveryPage />);

    expect(await screen.findByText("Synthetic queue member")).not.toBeNull();
    expect(await screen.findByText("Layanan admin belum tersedia (HTTP 503).")).not.toBeNull();
  });

  it("loads portal settings only in the Supabase DEV recovery session", async () => {
    vi.stubEnv("VITE_PLP_RUNTIME_ENVIRONMENT", "staging");
    vi.stubEnv("VITE_PLP_BACKEND_SOURCE", "supabase_dev_admin");
    vi.stubEnv("VITE_SUPABASE_URL", "https://rlbyswuwtbhssbicgeao.supabase.co");
    harness.config.mockReturnValue({
      endpoint: "https://rlbyswuwtbhssbicgeao.supabase.co/functions/v1/plp-admin",
      key: "sb_publishable_synthetic_test_only",
    });
    harness.call.mockImplementation(async (_env: unknown, operation: string) => {
      if (operation === "getCurrentAdminAccess") {
        return { status: "active", role: "admin", permissions: [] };
      }
      if (operation === "listPendingMemberClaims") return [];
      if (operation === "listMemberVerificationQueue") {
        return {
          rows: [],
          totalMatched: 0,
          hasMore: false,
          nextCursor: null,
          readOnly: true,
          approvalEnabled: false,
          sourceSnapshotDate: "2026-11-22",
        };
      }
      if (operation === "listPendingProfileUpdateRequests") {
        return { rows: [], totalMatched: 0, hasMore: false, nextCursor: null };
      }
      if (operation === "getSettings") {
        return { _id: "synthetic-settings-id", portalStatus: "open" };
      }
      throw new Error("Unexpected operation: " + operation);
    });
    window.sessionStorage.setItem(
      "plp:dev:admin-recovery-session:v1",
      JSON.stringify({
        token: "synthetic-admin-session-token-0000000000000000",
        expiresAt: Date.now() + 60_000,
      }),
    );
    const { AdminRecoveryPage } = await import("./AdminRecoveryPage");

    render(<AdminRecoveryPage />);

    expect(await screen.findByRole("heading", { name: "Portal global" })).not.toBeNull();
    await waitFor(() =>
      expect(harness.call).toHaveBeenCalledWith(expect.anything(), "getSettings", {}),
    );
  });
});
