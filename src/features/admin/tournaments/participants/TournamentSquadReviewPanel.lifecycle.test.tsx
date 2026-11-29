// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ data: {} as unknown, mutate: vi.fn(), error: vi.fn() }));
vi.mock("convex/react", () => ({ useQuery: () => state.data }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: state.error } }));
vi.mock("@/lib/admin-auth", () => ({ getAdminToken: () => "t", adminMutation: state.mutate }));
import { TournamentSquadReviewPanel } from "./TournamentSquadReviewPanel";

const squad = (id: string, status: string, name = `Squad ${id}`) => ({
  _id: id,
  name,
  status,
  logoUrl: null,
  captain: { _id: "c", ingameNickname: "Cap" },
  players: [1, 2, 3, 4, 5].map((n) => ({ _id: `${id}${n}`, ingameNickname: `P${n}` })),
  substitutes: [],
  disputedCount: 0,
  submittedAt: 0,
  group: null,
});
afterEach(() => {
  cleanup();
  state.mutate.mockReset();
  state.error.mockReset();
});

describe("admin squad review", () => {
  it("shows capacity, filters by search, and disables approve when full", () => {
    state.data = {
      capacity: 1,
      approvedCount: 1,
      canReview: true,
      squads: [squad("a", "approved", "Kopi"), squad("b", "pending", "Teh")],
    };
    render(<TournamentSquadReviewPanel tournamentId="x" />);
    expect(screen.getByText(/Approved 1 \/ 1/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Cari squad atau kapten"), { target: { value: "teh" } });
    expect(screen.queryByText("Kopi")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Detail" }));
    expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("requires a reason before rejecting", async () => {
    state.data = {
      capacity: 8,
      approvedCount: 0,
      canReview: true,
      squads: [squad("b", "pending")],
    };
    render(<TournamentSquadReviewPanel tournamentId="x" />);
    fireEvent.click(screen.getByRole("button", { name: "Detail" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(state.error).toHaveBeenCalledWith("Isi alasan penolakan.");
    expect(state.mutate).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Alasan penolakan Squad b"), {
      target: { value: "logo" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(state.mutate).toHaveBeenCalledWith(expect.anything(), {
      squadId: "b",
      decision: "reject",
      reason: "logo",
    });
  });
});
