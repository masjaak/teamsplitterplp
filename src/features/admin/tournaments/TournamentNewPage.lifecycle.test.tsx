// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  createEvent: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
  useNavigate: () => harness.navigate,
}));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "event-wizard-admin" }));
vi.mock("@/lib/tournaments", () => ({ createTournamentEvent: harness.createEvent }));
vi.mock("@/components/admin/AdminNav", () => ({
  AdminShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/features/admin/shared/shell/AdminCapabilityGate", () => ({
  AdminCapabilityGate: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/admin/AdminLoginGate", () => ({ AdminLoginGate: () => null }));

import { TournamentNewPage } from "./TournamentNewPage";

afterEach(() => {
  cleanup();
  harness.createEvent.mockReset();
  harness.navigate.mockReset();
});

describe("Tournament event wizard", () => {
  it("exposes form field labels to assistive technology", () => {
    render(<TournamentNewPage />);

    expect(screen.getByLabelText("Nama event")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Tipe kompetisi" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Format kompetisi" })).toBeTruthy();
  });

  it("creates a 32-team event through one atomic event request", async () => {
    harness.createEvent.mockResolvedValue({
      roomId: "room-created",
      tournamentId: "tournament-created",
      roomCode: "plp-cup",
      quotaPlayers: 160,
      idempotent: false,
    });
    render(<TournamentNewPage />);

    fireEvent.change(screen.getByPlaceholderText("Contoh: PLP Community Cup"), {
      target: { value: "PLP Community Cup" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "32" } });
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    expect(
      screen.getByRole("heading", { name: "Periksa ringkasan sebelum membuat event." }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Buat event" }));

    await waitFor(() => expect(harness.createEvent).toHaveBeenCalledTimes(1));
    expect(harness.createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: expect.any(String),
        name: "PLP Community Cup",
        competitionType: "5v5",
        capacity: 32,
        formatPreset: "round_robin_to_double",
        timezoneLabel: "WIB",
        openRegistration: false,
        bestOf: 1,
        finalBestOf: 3,
      }),
    );
    expect(harness.navigate).toHaveBeenCalledWith({
      to: "/admin/tournaments/$tournamentId",
      params: { tournamentId: "tournament-created" },
      search: { tab: "overview" },
    });
  });

  it("keeps the operator on capacity step when the team catalog limit is exceeded", () => {
    render(<TournamentNewPage />);
    fireEvent.change(screen.getByPlaceholderText("Contoh: PLP Community Cup"), {
      target: { value: "PLP Community Cup" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "41" } });
    fireEvent.click(screen.getByRole("button", { name: "Lanjut" }));

    expect(screen.getByRole("alert").textContent).toContain("Kapasitas harus 2–40 tim.");
    expect(screen.getByRole("heading", { name: "Tentukan jumlah peserta utama." })).toBeTruthy();
    expect(harness.createEvent).not.toHaveBeenCalled();
  });
});
