// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  row: { _id: "mabar1", portalStatus: "open" } as Record<string, unknown>,
  setPortalStatus: vi.fn(),
  convexQuery: vi.fn(),
}));
vi.mock("convex/react", () => ({ useQuery: harness.convexQuery }));
vi.mock("@/lib/plp-supabase-admin", () => ({ isSupabaseAdminRuntime: () => true }));
vi.mock("@/lib/mabar-settings", () => ({
  fetchMabarSettingsRow: async () => ({ ...harness.row }),
  setPortalStatus: harness.setPortalStatus,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { AdminAnnouncementsSection } from "./AdminAnnouncementsSection";

afterEach(cleanup);

describe("portal status panel on the Supabase runtime", () => {
  it("saves with the persisted row id and renders the refreshed readback", async () => {
    harness.setPortalStatus.mockImplementation(async (input: { status: string }) => {
      harness.row = { ...harness.row, portalStatus: input.status };
    });
    render(<AdminAnnouncementsSection />);
    const close = await screen.findByRole("button", { name: /Tutup Portal/ });
    await waitFor(() => expect((close as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(close);
    await screen.findByRole("button", { name: /Buka Portal/ });
    expect(harness.setPortalStatus).toHaveBeenCalledWith(
      expect.objectContaining({ id: "mabar1", status: "maintenance" }),
    );
    expect(harness.convexQuery).not.toHaveBeenCalled();
  });
});
