// @vitest-environment happy-dom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  adminCall: vi.fn(),
  convexQuery: vi.fn(),
}));

vi.mock("@/lib/admin-auth", () => ({ getSupabaseAdminToken: () => "supabase-admin-session" }));
vi.mock("@/lib/admin-session-lifecycle", () => ({
  useAdminSessionLifecycle: () => ({ token: "supabase-admin-session", revision: 1 }),
}));
vi.mock("@/lib/plp-supabase-dev-config", () => ({
  getSupabaseDevRoomsEnvFromVite: () => ({
    VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
    VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
    VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
  }),
}));
vi.mock("@/lib/plp-supabase-admin", () => ({
  isSupabaseAdminRuntime: () => true,
  isCanonicalRuntimeEnabled: () => false,
  callSupabaseAdmin: harness.adminCall,
}));
vi.mock("@/features/admin/shared/overview/AdminDashboardWidgets", () => ({
  AdminDashboardWidgets: () => null,
}));
vi.mock("convex/react", () => ({ useQuery: harness.convexQuery }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

import { DashboardPage } from "./DashboardPage";

afterEach(() => {
  cleanup();
  harness.adminCall.mockReset();
  harness.convexQuery.mockReset();
});

describe("canonical Supabase admin dashboard", () => {
  it("renders persisted dashboard summary data through the authenticated Supabase contract", async () => {
    const summary = {
      activeRooms: 12,
      registrationOpen: 5,
      upcomingTournaments: 3,
      participantCount: 24,
      needsAttention: 2,
    };
    harness.adminCall.mockResolvedValue(summary);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={client}>
        <DashboardPage adminToken="supabase-admin-session" />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByText("12")).toBeTruthy());
    expect(screen.getByText("Room aktif")).toBeTruthy();
    expect(screen.getByText("Pendaftaran terbuka")).toBeTruthy();
    // No Convex access snapshot on this branch: only the tournament row, no private rows.
    expect(screen.queryByText("Review menunggu moderasi")).toBeNull();
    expect(screen.getAllByText("2 turnamen draft").length).toBeGreaterThan(0);
    expect(screen.getByText("3 turnamen mendatang")).toBeTruthy();
    expect(harness.adminCall).toHaveBeenCalledWith(
      expect.objectContaining({ VITE_PLP_RUNTIME_ENVIRONMENT: "staging" }),
      "dashboardSummary",
      { adminToken: "supabase-admin-session" },
    );
    expect(harness.convexQuery).not.toHaveBeenCalled();
  });
});
