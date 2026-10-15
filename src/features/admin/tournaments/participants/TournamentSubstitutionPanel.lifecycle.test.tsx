// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TournamentData } from "../model/types";
const calls = vi.hoisted(() => ({ preview: vi.fn(), apply: vi.fn() }));
vi.mock("@/lib/tournaments", () => ({
  previewTournamentSubstitution: calls.preview,
  applyTournamentSubstitution: calls.apply,
}));
import { TournamentSubstitutionPanel } from "./TournamentSubstitutionPanel";
const data = {
  tournament: {
    _id: "cup",
    revision: 9,
    status: "ongoing",
    registrationPolicy: "solo_v2",
    rosterStatus: "locked",
    participantMode: "team",
    teamSize: 5,
  },
  playerCandidates: [],
  participants: [],
  teamCandidates: [
    {
      participantId: "team-1",
      name: "Team One",
      status: "selected",
      roster: [
        {
          playerId: "player-out",
          displayName: "Member Out",
          nickname: "Out",
          assignedRole: "Roamer",
        },
      ],
    },
  ],
  waitlistCandidates: [
    {
      _id: "player-in",
      name: "Reserve",
      nickname: "Reserve",
      rank: "Mythic",
      rankStars: 40,
      tournamentQueueOrder: 2,
      eligible: true,
      isValid: true,
    },
  ],
} as unknown as TournamentData;
afterEach(() => {
  cleanup();
  calls.preview.mockReset();
  calls.apply.mockReset();
});
describe("locked roster substitution controls", () => {
  it("previews a replacement and confirms the reasoned change without schedule edits", async () => {
    calls.preview.mockResolvedValue({
      expectedRevision: 9,
      fingerprint: "sub-v1",
      bypassesQueue: true,
      requiresReason: true,
      queueOrder: 2,
      outgoingName: "Out",
      replacementName: "Reserve",
      assignedRole: "Jungler",
      rank: "Mythic",
      rankStars: 40,
    });
    calls.apply.mockResolvedValue({ updated: true });
    render(<TournamentSubstitutionPanel data={data} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Peserta / team" }));
    fireEvent.click(screen.getByRole("option", { name: "Team One" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Pemain yang diganti" }));
    fireEvent.click(screen.getByRole("option", { name: "Out · Roamer" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Pemain pengganti dari waitlist" }));
    fireEvent.click(screen.getByRole("option", { name: /Reserve · antrean 2/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Alasan substitusi" }), {
      target: { value: "Emergency" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tinjau substitusi" }));
    await waitFor(() =>
      expect(calls.preview).toHaveBeenCalledWith(
        expect.objectContaining({
          participantId: "team-1",
          outgoingPlayerId: "player-out",
          replacementPlayerId: "player-in",
          expectedRevision: 9,
          reason: "Emergency",
        }),
      ),
    );
    expect(screen.getByText(/Kandidat melewati urutan waitlist/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Konfirmasi substitusi" }));
    fireEvent.click(screen.getByRole("button", { name: "Terapkan substitusi" }));
    await waitFor(() =>
      expect(calls.apply).toHaveBeenCalledWith(
        expect.objectContaining({
          fingerprint: "sub-v1",
          expectedRevision: 9,
          reason: "Emergency",
          confirm: true,
        }),
      ),
    );
  });
  it("does not expose substitution outside an ongoing locked V2 event", () => {
    const view = render(
      <TournamentSubstitutionPanel
        data={{ ...data, tournament: { ...data.tournament, status: "completed" } }}
      />,
    );
    expect(view.container.textContent).toBe("");
  });
});
