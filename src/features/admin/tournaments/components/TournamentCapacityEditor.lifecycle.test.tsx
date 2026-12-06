// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TournamentData } from "../model/types";
const calls = vi.hoisted(() => ({ preview: vi.fn(), apply: vi.fn() }));
vi.mock("@/lib/tournaments", () => ({
  previewTournamentCapacityChange: calls.preview,
  applyTournamentCapacityChange: calls.apply,
}));
import { TournamentCapacityEditor } from "./TournamentCapacityEditor";
const data = {
  tournament: {
    _id: "cup",
    revision: 7,
    status: "registration_open",
    participantMode: "team",
    teamSize: 5,
    registrationPolicy: "solo_v2",
    rosterStatus: "pending",
  },
  room: { maxPlayers: 10 },
} as unknown as TournamentData;
afterEach(() => {
  cleanup();
  calls.preview.mockReset();
  calls.apply.mockReset();
});
describe("Tournament V2 capacity editing", () => {
  it("previews a player-preserving increase and confirms with an audit reason", async () => {
    calls.preview.mockResolvedValue({
      canApply: true,
      currentCapacity: 2,
      nextCapacity: 3,
      targetPlayers: 15,
      mainRegistrationCount: 10,
      eligibleMainCount: 9,
      waitlistCount: 4,
      willRequireTeamRegeneration: true,
      expectedRevision: 7,
      fingerprint: "preview-v1",
      blockers: [],
    });
    calls.apply.mockResolvedValue({ updated: true, targetPlayers: 15, revision: 8 });
    render(<TournamentCapacityEditor data={data} />);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah tim" }), {
      target: { value: "3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tinjau perubahan kapasitas" }));
    await waitFor(() =>
      expect(calls.preview).toHaveBeenCalledWith({
        tournamentId: "cup",
        capacity: 3,
        expectedRevision: 7,
      }),
    );
    await waitFor(() => expect(screen.getByText(/10 main registrants/)).toBeTruthy());
    expect(screen.getByText(/4 menunggu/)).toBeTruthy();
    expect(screen.getByText(/disetujui lagi sebelum roster lock/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Konfirmasi perubahan kapasitas" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Alasan perubahan kapasitas" }), {
      target: { value: "Tambah satu tim" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Terapkan kapasitas" }));
    await waitFor(() =>
      expect(calls.apply).toHaveBeenCalledWith({
        tournamentId: "cup",
        capacity: 3,
        expectedRevision: 7,
        fingerprint: "preview-v1",
        confirm: true,
        reason: "Tambah satu tim",
      }),
    );
  });
  it("displays server blockers and never opens confirmation for a decrease that evicts entrants", async () => {
    calls.preview.mockResolvedValue({
      canApply: false,
      currentCapacity: 2,
      nextCapacity: 1,
      targetPlayers: 5,
      mainRegistrationCount: 10,
      eligibleMainCount: 10,
      waitlistCount: 0,
      expectedRevision: 7,
      fingerprint: "blocked",
      blockers: ["Kapasitas tidak boleh lebih kecil dari main registrations yang masih aktif."],
    });
    render(<TournamentCapacityEditor data={data} />);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah tim" }), {
      target: { value: "1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tinjau perubahan kapasitas" }));
    await waitFor(() => expect(screen.getByText(/Kapasitas tidak boleh lebih kecil/)).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Konfirmasi perubahan kapasitas" })).toBeNull();
    expect(calls.apply).not.toHaveBeenCalled();
  });
});
