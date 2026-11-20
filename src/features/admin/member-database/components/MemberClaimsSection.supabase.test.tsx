// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminCall: vi.fn(),
  supabaseToken: "a".repeat(64),
}));

vi.mock("@/lib/admin-auth", () => ({
  getAdminToken: () => null,
  getSupabaseAdminToken: () => mocks.supabaseToken,
}));
vi.mock("@/lib/plp-supabase-admin", () => ({
  callSupabaseDevPortalAdmin: mocks.adminCall,
}));
vi.mock("@/lib/use-admin-mutation", () => ({ useAdminMutation: vi.fn() }));
vi.mock("convex/react", () => ({
  useQuery: vi.fn(() => {
    throw new Error("Convex query was used");
  }),
}));
vi.mock("@/lib/plp-supabase-dev-config", () => ({
  getSupabaseDevRoomsEnvFromVite: () => ({ VITE_PLP_SUPABASE_MEMBER_DATABASE: "true" }),
  isSupabaseDevMemberDatabaseEnabled: () => true,
}));

import { PendingClaimsSection } from "./MemberClaimsSection";

afterEach(() => {
  cleanup();
  mocks.adminCall.mockReset();
});

describe("Supabase DEV member claim review", () => {
  it("loads and reviews claims through plp-admin without calling Convex", async () => {
    const claim = {
      _id: "memberClaims:fixture",
      requesterName: "Test Member",
      requesterEmailMasked: "t***@example.test",
      matchReason: "nickname",
      confidence: "weak",
      note: null,
      requestedAt: 1_790_000_000_000,
      row: {
        _id: "memberDatabaseRows:fixture",
        displayName: "Test Member",
        plpUsername: "test-member",
        mlbbNickname: "Player",
        mlbbId: "12345678",
        role: "Roam",
        rank: "Mythic",
        city: "Bandung",
        province: "Jawa Barat",
        status: "unclaimed",
        emailMasked: "t***@example.test",
        email: "test@example.test",
      },
    };
    mocks.adminCall.mockImplementation(async (_env, operation) => {
      if (operation === "listPendingMemberClaims") return [claim];
      if (operation === "listClaimedMemberRows") return { rows: [], total: 0, capped: false };
      return { ok: true, decision: "approved" };
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <PendingClaimsSection />
      </QueryClientProvider>,
    );

    expect((await screen.findAllByText("Test Member", { exact: false })).length).toBeGreaterThan(0);
    expect(screen.getByText("Pending (1)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Approve/ }));
    await waitFor(() =>
      expect(mocks.adminCall).toHaveBeenCalledWith(
        expect.objectContaining({ VITE_PLP_SUPABASE_MEMBER_DATABASE: "true" }),
        "reviewMemberClaim",
        { adminToken: mocks.supabaseToken, claimId: "memberClaims:fixture", decision: "approved" },
      ),
    );
  });
});
