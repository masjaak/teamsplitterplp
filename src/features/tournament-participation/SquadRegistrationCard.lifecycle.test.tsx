// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
const state = vi.hoisted(() => ({ mine: {} as unknown, options: [] as unknown, submit: vi.fn() }));
vi.mock("@clerk/tanstack-react-start", () => ({
  useUser: () => ({ user: { id: "captain" }, isLoaded: true }),
  useClerk: () => ({ openSignIn: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("convex/react", () => ({
  useQuery: (ref: unknown) =>
    getFunctionName(ref as never).endsWith("getMine") ? state.mine : state.options,
  useMutation: (ref: unknown) =>
    getFunctionName(ref as never).endsWith("submit") ? state.submit : vi.fn(),
}));
import { SquadRegistrationCard } from "./SquadRegistrationCard";

const base = {
  eligible: true,
  myProfileId: "me",
  rules: { activePlayers: 5, maxSubstitutes: 2 },
  capacity: 8,
  approvedCount: 3,
  canEdit: true,
};
afterEach(cleanup);

describe("member squad registration", () => {
  it("explains ineligibility instead of showing the form", () => {
    state.mine = { eligible: false };
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    expect(screen.getByText(/member PLP terverifikasi/)).toBeTruthy();
  });

  it("blocks submit until name, logo, full roster and consent are present", () => {
    state.mine = { ...base, squad: null };
    state.options = [{ _id: "p2", ingameNickname: "Two", mainRole: "Mid", currentRank: "Epic" }];
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    const submit = screen.getByRole("button", { name: "Kirim pendaftaran" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(screen.getByText("Isi nama squad.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Nama squad"), { target: { value: "Kopi" } });
    expect(screen.getByText("Upload logo squad.")).toBeTruthy();
    expect(screen.getByText(/Pemain utama 1\/5/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Two sebagai pemain utama" }));
    expect(screen.getByText(/Pemain utama 2\/5/)).toBeTruthy();
  });

  it("shows status, roster and remaining slots for a pending squad", () => {
    state.mine = {
      ...base,
      squad: {
        _id: "s",
        name: "Kopi",
        status: "pending",
        logoUrl: null,
        logoStorageId: "x",
        captain: { _id: "me", ingameNickname: "Cap" },
        players: [{ _id: "me", ingameNickname: "Cap" }],
        substitutes: [],
        disputedCount: 0,
        isCaptain: true,
      },
    };
    render(<SquadRegistrationCard roomId="room" tournamentId="t" />);
    expect(screen.getByText("Menunggu review admin")).toBeTruthy();
    expect(screen.getByText(/Slot tersisa: 5 dari 8/)).toBeTruthy();
    expect(screen.getByRole("img", { name: "Logo Kopi" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit squad" })).toBeTruthy();
  });
});
