// @vitest-environment happy-dom
import { cleanup, render, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  access: undefined as { role: string; status: string; permissions: string[] } | undefined,
  calls: [] as Array<[string, unknown]>,
  analyticsEnabled: false,
  supabaseRuntime: false,
  analytics: undefined as
    | {
        complete: boolean;
        capturedAt: number | null;
        recentCapped: boolean;
        landingViews: {
          total: number | null;
          today: number;
          last7d: number;
          trend7d: number[];
        };
        appOpens: {
          total: number | null;
          last24h: number;
          activeUsersLast24h: number;
          trend7d: number[];
        };
      }
    | undefined,
  onAnalyticsSignal: undefined as (() => void) | undefined,
}));

vi.mock("@/lib/admin-auth", () => ({
  ADMIN_ACCESS_CHANGED_EVENT: "plp:admin-access-changed",
  getAdminToken: () => "dashboard-widget-token",
  getSupabaseAdminToken: () =>
    harness.analyticsEnabled || harness.supabaseRuntime ? "supabase-admin-token" : null,
  getCurrentAdminAccess: async () => harness.access,
}));
vi.mock("@/lib/plp-supabase-dev-config", () => ({
  getSupabaseDevRoomsEnvFromVite: () => ({
    VITE_PLP_SUPABASE_ANALYTICS_EVENTS: harness.analyticsEnabled ? "true" : "false",
  }),
}));
vi.mock("@/lib/plp-supabase-admin", () => ({
  isSupabaseAdminRuntime: () => harness.analyticsEnabled || harness.supabaseRuntime,
  isCanonicalRuntimeEnabled: () => false,
}));
vi.mock("@/lib/plp-supabase-admin-analytics", () => ({
  getSupabaseAdminAnalyticsStats: async () => harness.analytics,
  subscribeToSupabaseDevAdminAnalyticsSignal: (_env: unknown, onChange: () => void) => {
    harness.onAnalyticsSignal = onChange;
    return () => {
      harness.onAnalyticsSignal = undefined;
    };
  },
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("convex/react", () => ({
  useQuery: (reference: unknown, args: unknown) => {
    const name = getFunctionName(reference as never);
    harness.calls.push([name, args]);
    if (name === "auth:getCurrentAdminAccess") return harness.access;
    if (args === "skip") return undefined;
    return undefined;
  },
}));

import { AdminDashboardWidgets } from "./AdminDashboardWidgets";

afterEach(() => {
  cleanup();
  harness.access = undefined;
  harness.calls = [];
  harness.analyticsEnabled = false;
  harness.supabaseRuntime = false;
  harness.analytics = undefined;
  harness.onAnalyticsSignal = undefined;
});

describe("AdminDashboardWidgets capability admission", () => {
  it("skips dashboard and Hermes subscriptions without their respective grants", async () => {
    harness.access = { role: "admin", status: "active", permissions: ["tournament_management"] };
    const view = render(<AdminDashboardWidgets />);

    await waitFor(() => expect(harness.calls.length).toBeGreaterThan(0));
    expect(
      harness.calls.filter(
        ([name, args]) => name !== "auth:getCurrentAdminAccess" && args !== "skip",
      ),
    ).toEqual([]);

    harness.access = { role: "admin", status: "active", permissions: ["dashboard"] };
    view.rerender(<AdminDashboardWidgets />);
    await waitFor(() =>
      expect(
        harness.calls.some(
          ([name, args]) => name === "communityStats:getAdminDashboardStats" && args !== "skip",
        ),
      ).toBe(true),
    );
    expect(
      harness.calls.some(([name, args]) => name === "hermesOps:getOps" && args !== "skip"),
    ).toBe(false);

    harness.access = {
      role: "admin",
      status: "active",
      permissions: ["dashboard", "hermes_ops"],
    };
    view.rerender(<AdminDashboardWidgets />);
    await waitFor(() =>
      expect(
        harness.calls.some(([name, args]) => name === "hermesOps:getOps" && args !== "skip"),
      ).toBe(true),
    );
  });

  it("renders only the Supabase analytics slice and refreshes it from the coarse signal", async () => {
    harness.analyticsEnabled = true;
    harness.access = { role: "admin", status: "active", permissions: ["dashboard"] };
    harness.analytics = {
      complete: false,
      capturedAt: null,
      recentCapped: false,
      landingViews: { total: null, today: 2, last7d: 3, trend7d: [0, 0, 0, 0, 0, 1, 2] },
      appOpens: {
        total: null,
        last24h: 4,
        activeUsersLast24h: 2,
        trend7d: [0, 0, 0, 0, 0, 2, 2],
      },
    };
    const view = render(<AdminDashboardWidgets />);

    await waitFor(() => expect(view.getByText("Landing Views")).toBeTruthy());
    expect(view.getByText("App Opens")).toBeTruthy();
    expect(view.queryByText("Signed-in Users")).toBeNull();
    expect(
      harness.calls.some(
        ([name, args]) => name === "communityStats:getAdminAnalyticsStats" && args !== "skip",
      ),
    ).toBe(false);
    expect(harness.onAnalyticsSignal).toBeTypeOf("function");
  });

  it("does not query Convex or show fabricated detailed counts in the Supabase runtime", async () => {
    harness.supabaseRuntime = true;
    harness.access = { role: "admin", status: "active", permissions: ["dashboard"] };
    const view = render(<AdminDashboardWidgets />);
    await waitFor(() => expect(view.getByText(/Rincian analytics belum diaktifkan/)).toBeTruthy());
    expect(harness.calls.filter(([, args]) => args !== "skip")).toEqual([]);
  });
});
