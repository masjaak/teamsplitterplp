// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BRANDED_TEAMS } from "@/lib/branded-teams";

const harness = vi.hoisted(() => ({
  call: vi.fn(),
  convexQuery: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("convex/react", () => ({ useQuery: harness.convexQuery }));
vi.mock("@/lib/teams", () => ({ setTeamDisabled: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "admin-token" }));
vi.mock("@/lib/plp-supabase-admin", () => ({
  isSupabaseAdminRuntime: () => true,
  callSupabaseAdmin: harness.call,
}));
vi.mock("sonner", () => ({ toast: { success: harness.success, error: harness.error } }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));

import { TeamManagement } from "./TeamManagementSection";

const first = BRANDED_TEAMS[0];
function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TeamManagement />
    </QueryClientProvider>,
  );
}
function firstRow() {
  return screen.getByText(first.name).closest("div.grid") as HTMLElement;
}

beforeEach(() => {
  harness.call.mockReset();
  harness.convexQuery.mockReset();
  harness.success.mockReset();
  harness.error.mockReset();
});
afterEach(cleanup);

describe("Team Management on the Supabase admin runtime", () => {
  it("reads disabled codes from plp-admin and never queries Convex", async () => {
    harness.call.mockResolvedValue({ _id: "cfg1", disabledCodes: [first.code] });
    renderSection();
    await waitFor(() => expect(within(firstRow()).getByText("Nonaktif")).not.toBeNull());
    expect(harness.call).toHaveBeenCalledWith(expect.anything(), "getAdminSettings", {
      adminToken: "admin-token",
      collection: "teamCatalogSettings",
    });
    expect(screen.getByText(`${BRANDED_TEAMS.length - 1} aktif · 1 nonaktif`)).not.toBeNull();
    expect(harness.convexQuery).not.toHaveBeenCalled();
  });

  it("saves the full disabled list and renders the persisted readback", async () => {
    harness.call.mockImplementation(async (_env, operation, args) => {
      if (operation === "getAdminSettings") return { _id: "cfg1", disabledCodes: [] };
      return { _id: "cfg1", disabledCodes: args.patch.disabledCodes };
    });
    renderSection();
    await waitFor(() => expect(within(firstRow()).getByText("Aktif")).not.toBeNull());
    fireEvent.click(within(firstRow()).getByRole("button", { name: "Nonaktifkan" }));
    await waitFor(() => expect(within(firstRow()).getByText("Nonaktif")).not.toBeNull());
    expect(harness.call).toHaveBeenCalledWith(expect.anything(), "saveAdminSettings", {
      adminToken: "admin-token",
      collection: "teamCatalogSettings",
      id: "cfg1",
      patch: { disabledCodes: [first.code] },
    });
    expect(harness.success).toHaveBeenCalledWith(`${first.code} dinonaktifkan.`);
  });

  it("keeps the previous state and reports a rejected save", async () => {
    harness.call.mockImplementation(async (_env, operation) => {
      if (operation === "getAdminSettings") return { _id: "cfg1", disabledCodes: [] };
      throw new Error("Akses admin ditolak.");
    });
    renderSection();
    await waitFor(() => expect(within(firstRow()).getByText("Aktif")).not.toBeNull());
    fireEvent.click(within(firstRow()).getByRole("button", { name: "Nonaktifkan" }));
    await waitFor(() => expect(harness.error).toHaveBeenCalled());
    expect(within(firstRow()).getByText("Aktif")).not.toBeNull();
  });

  it("shows a read failure instead of pretending every team is active", async () => {
    harness.call.mockRejectedValue(new Error("Admin operation is not enabled yet."));
    renderSection();
    await waitFor(() => expect(screen.getByRole("alert")).not.toBeNull());
    expect(screen.queryByText(first.name)).toBeNull();
  });
});
