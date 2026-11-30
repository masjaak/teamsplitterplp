// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BRANDED_TEAMS } from "@/lib/branded-teams";

const harness = vi.hoisted(() => ({
  settings: undefined as unknown,
  toggle: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("convex/react", () => ({ useQuery: () => harness.settings }));
vi.mock("@/lib/teams", () => ({ setTeamDisabled: harness.toggle }));
vi.mock("sonner", () => ({ toast: { success: harness.success, error: harness.error } }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));

import { TeamManagement } from "./TeamManagementSection";

function rows(firstActive = true) {
  return {
    disabledCodes: firstActive ? [] : [BRANDED_TEAMS[0].code],
    catalog: BRANDED_TEAMS.slice(0, 2).map((team, i) => ({
      ...team,
      active: i === 0 ? firstActive : true,
    })),
  };
}
function firstRow() {
  return screen.getByText(BRANDED_TEAMS[0].name).closest("div.grid") as HTMLElement;
}
beforeEach(() => {
  harness.settings = rows();
  harness.toggle.mockReset().mockResolvedValue({ disabledCodes: [] });
  harness.success.mockReset();
  harness.error.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Team Management query and command lifetimes", () => {
  it("presents the Pencil catalog columns, readable mobile records and snapshot guidance", () => {
    render(<TeamManagement />);
    expect(screen.getByRole("heading", { name: "Tim" })).not.toBeNull();
    expect(screen.getByRole("table", { name: "Katalog identitas tim" })).not.toBeNull();
    for (const name of ["Tim", "Kode katalog", "Ketersediaan", "Aksi"]) {
      expect(screen.getByRole("columnheader", { name })).not.toBeNull();
    }
    expect(screen.getByText("Identitas turnamen tetap")).not.toBeNull();
    expect(
      screen.getByText(/Ketersediaan katalog tidak mengubah tim pada turnamen/),
    ).not.toBeNull();
  });

  it("waits three seconds for slow readback and cancels the timer when settings arrive", () => {
    vi.useFakeTimers();
    harness.settings = undefined;
    const view = render(<TeamManagement />);
    expect(screen.queryByText(/default semua aktif/)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(2999);
    });
    expect(screen.queryByText(/default semua aktif/)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText(/default semua aktif/)).not.toBeNull();
    harness.settings = rows();
    view.rerender(<TeamManagement />);
    expect(screen.queryByText(/default semua aktif/)).toBeNull();
    expect(screen.getByText(/2 aktif · 0 nonaktif/)).not.toBeNull();
    harness.settings = undefined;
    view.rerender(<TeamManagement />);
    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the selected code busy until acknowledgment and waits for canonical readback", async () => {
    let resolve!: (value: { disabledCodes: string[] }) => void;
    harness.toggle.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const view = render(<TeamManagement />);
    fireEvent.click(within(firstRow()).getByRole("button", { name: "Nonaktifkan" }));
    expect(harness.toggle).toHaveBeenCalledWith(BRANDED_TEAMS[0].code, true);
    expect(
      (within(firstRow()).getByRole("button", { name: "…" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await act(async () => {
      resolve({ disabledCodes: [BRANDED_TEAMS[0].code] });
    });
    expect(harness.success).toHaveBeenCalledWith(`${BRANDED_TEAMS[0].code} dinonaktifkan.`);
    expect(within(firstRow()).getByText("Aktif")).not.toBeNull();
    harness.settings = rows(false);
    view.rerender(<TeamManagement />);
    expect(within(firstRow()).getByText("Nonaktif")).not.toBeNull();
    expect(screen.getByText(/1 aktif · 1 nonaktif/)).not.toBeNull();
  });

  it("retains the catalog and clears busy state after a rejected command", async () => {
    harness.settings = rows(false);
    harness.toggle.mockRejectedValue({ data: "Perubahan ditolak." });
    render(<TeamManagement />);
    fireEvent.click(within(firstRow()).getByRole("button", { name: "Aktifkan" }));
    await waitFor(() => expect(harness.error).toHaveBeenCalledWith("Perubahan ditolak."));
    expect(harness.toggle).toHaveBeenCalledWith(BRANDED_TEAMS[0].code, false);
    expect(within(firstRow()).getByText("Nonaktif")).not.toBeNull();
    expect(
      (within(firstRow()).getByRole("button", { name: "Aktifkan" }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(harness.success).not.toHaveBeenCalled();
  });
});
