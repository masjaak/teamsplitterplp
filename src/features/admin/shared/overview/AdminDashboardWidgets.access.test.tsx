// @vitest-environment happy-dom
import { cleanup, render, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  access: undefined as any,
  calls: [] as Array<[string, unknown]>,
}));

vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "dashboard-widget-token" }));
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
});
