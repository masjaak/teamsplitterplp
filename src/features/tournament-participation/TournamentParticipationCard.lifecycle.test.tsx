// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
const state = vi.hoisted(() => ({
  participation: {} as unknown,
  join: vi.fn(),
  leave: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("@clerk/tanstack-react-start", () => ({
  useUser: () => ({ user: { id: "member" }, isLoaded: true }),
  useClerk: () => ({ openSignIn: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: state.toast, error: vi.fn(), warning: vi.fn() } }));
vi.mock("convex/react", () => ({
  useQuery: (ref: unknown) =>
    getFunctionName(ref as never).endsWith("getMyTournamentParticipation")
      ? state.participation
      : null,
  useMutation: (ref: unknown) =>
    getFunctionName(ref as never).endsWith("leaveTournament") ? state.leave : state.join,
}));
import { TournamentParticipationCard } from "./TournamentParticipationCard";
function view(status: string, extra = {}) {
  return {
    isLoggedIn: true,
    memberProfile: { ingameNickname: "Nick", mainRole: "Roamer", currentRank: "Mythic" },
    participant: { isValid: true },
    preferredTeammates: [],
    assignedTeam: null,
    team: null,
    tournamentMode: "team",
    participationMode: "solo",
    status,
    canEdit: true,
    canLeave: true,
    teamJoinEnabled: false,
    registrationPolicy: "solo_v2",
    ...extra,
  };
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  state.join.mockReset();
  state.leave.mockReset();
  state.toast.mockReset();
});
describe("V2 member registration status", () => {
  it("shows waitlist queue and manual promotion expectations with a cancellation action", () => {
    state.participation = view("waitlisted", { queueOrder: 3, registrationState: "waitlist" });
    render(<TournamentParticipationCard room={{ id: "room" }} roomCode="cup" matches={[]} />);
    expect(screen.getByRole("heading", { name: "Kamu masuk waiting list" })).toBeTruthy();
    expect(screen.getByText(/Nomor antrean: 3/)).toBeTruthy();
    expect(screen.getByText(/Admin memilih peserta/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Batalkan pendaftaran" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ikut Solo" })).toBeNull();
  });
  it("reports a new waitlist admission from the server result", async () => {
    state.participation = view("not_joined", { participant: null, canLeave: false });
    state.join.mockResolvedValue({ registrationState: "waitlist", queueOrder: 7 });
    render(<TournamentParticipationCard room={{ id: "room" }} roomCode="cup" matches={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Daftar solo" }));
    await waitFor(() =>
      expect(state.toast).toHaveBeenCalledWith("Pendaftaran masuk waiting list · antrean 7."),
    );
  });
  it("shows individual roster lock without a leave or register control", () => {
    state.participation = view("joined", {
      tournamentMode: "individual",
      rosterStatus: "locked",
      canEdit: false,
      canLeave: false,
    });
    render(<TournamentParticipationCard room={{ id: "room" }} roomCode="cup" matches={[]} />);
    expect(screen.getByText(/Roster terkunci/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Daftar solo|Batalkan/ })).toBeNull();
  });
});
