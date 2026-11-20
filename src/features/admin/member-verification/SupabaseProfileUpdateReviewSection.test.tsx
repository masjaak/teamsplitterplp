// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminCall: vi.fn(),
  subscribe: vi.fn(() => vi.fn()),
  adminToken: "a".repeat(64),
}));

vi.mock("@/lib/admin-auth", () => ({
  getSupabaseAdminToken: () => mocks.adminToken,
}));
vi.mock("@/lib/plp-supabase-admin", () => ({
  callSupabaseDevPortalAdmin: mocks.adminCall,
  subscribeToSupabaseDevProfileUpdateAdminSignal: mocks.subscribe,
}));
vi.mock("@/lib/plp-supabase-dev-config", () => ({
  getSupabaseDevRoomsEnvFromVite: () => ({
    VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
    VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
    VITE_PLP_SUPABASE_MEMBER_SELF: "true",
    VITE_PLP_SUPABASE_PROFILE_UPDATES: "true",
  }),
  isSupabaseDevProfileUpdatesEnabled: () => true,
}));
vi.mock("convex/react", () => ({
  useQuery: () => {
    throw new Error("Convex query was used");
  },
}));

import { SupabaseProfileUpdateReviewSection } from "./SupabaseProfileUpdateReviewSection";

afterEach(() => {
  cleanup();
  mocks.adminCall.mockReset();
  mocks.subscribe.mockClear();
});

describe("Supabase DEV profile update review", () => {
  it("loads and reviews requests through the admin RPC, with realtime invalidation", async () => {
    const request = {
      requestId: "profileUpdateRequests:fixture",
      profileId: "profiles:fixture",
      profile: {
        profileId: "profiles:fixture",
        bucket: "verified_member",
        displayName: "Test Member",
        plpUsername: null,
        discordUsername: null,
        whatsappDisplayName: "081234567891",
        mlbbNickname: "Player",
        mlbbIdMasked: "12345678",
        mlbbServerId: "1234",
        memberStatus: "verified_member",
        updatedAt: 1_790_000_000_000,
      },
      currentSnapshot: { displayName: "Old Name" },
      proposedChanges: { displayName: "New Name" },
      changedFields: ["displayName"],
      status: "pending",
      submittedAt: 1_790_000_000_000,
      reviewedAt: null,
      reviewedBy: null,
      rejectionReason: null,
    };
    mocks.adminCall.mockImplementation(async (_env, operation) => {
      if (operation === "listPendingProfileUpdateRequests")
        return { rows: [request], totalMatched: 1, hasMore: false, nextCursor: null };
      return {
        ok: true,
        requestId: request.requestId,
        profileId: request.profileId,
        status: "approved",
      };
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <SupabaseProfileUpdateReviewSection />
      </QueryClientProvider>,
    );

    expect((await screen.findAllByText("Test Member", { exact: false })).length).toBeGreaterThan(0);
    expect(mocks.subscribe).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Approve Update" }));
    await waitFor(() =>
      expect(mocks.adminCall).toHaveBeenCalledWith(
        expect.objectContaining({ VITE_PLP_SUPABASE_PROFILE_UPDATES: "true" }),
        "reviewProfileUpdateRequest",
        { adminToken: mocks.adminToken, requestId: request.requestId, decision: "approved" },
      ),
    );
  });
});
