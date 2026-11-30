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
  it("labels explicit roster conflicts as needing correction", () => {
    state.data = {
      capacity: 8,
      approvedCount: 0,
      canReview: true,
      squads: [
        { ...squad("b", "draft"), readiness: { accepted: 4, total: 5, ready: false, rejected: 1 } },
      ],
    };
    render(<TournamentSquadReviewPanel tournamentId="x" />);
    expect(screen.getAllByText("Perlu perbaikan roster")).toHaveLength(2); // column + phone summary
  });
  it("shows the current invitation instead of historical confirmation", () => {
    state.data = {
      capacity: 8,
      approvedCount: 0,
      canReview: true,
      squads: [
        {
          ...squad("b", "draft"),
          invitations: [
            { profileId: "b2", role: "player", status: "revoked", confirmationSource: "admin" },
            { profileId: "b2", role: "player", status: "pending" },
          ],
        },
      ],
    };
    render(<TournamentSquadReviewPanel tournamentId="x" />);
    fireEvent.click(screen.getByRole("button", { name: "Detail" }));
    expect(screen.queryByText(/dikonfirmasi Admin/)).toBeNull();
    expect(screen.getByText("· menunggu", { selector: "span" })).toBeTruthy();
  });
  it("shows approve, hold and reject on every row without opening the detail", () => {
    state.data = {
      capacity: 8,
      approvedCount: 0,
      canReview: true,
      squads: [squad("a", "draft"), squad("b", "pending"), squad("h", "held")],
    };
    render(<TournamentSquadReviewPanel tournamentId="x" />);
    expect(screen.getByRole("button", { name: "Approve Squad a" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hold Squad b" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject Squad h" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lanjutkan review Squad h" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hold Squad h" })).toBeNull();
  });

  it("blocks confirmation and names each roster conflict", () => {
    state.data = {
      capacity: 8,
      approvedCount: 0,
      canReview: true,
      squads: [
        {
          ...squad("b", "draft"),
          disputedCount: 1,
          readiness: { accepted: 3, total: 5, ready: false, rejected: 1, expired: 1 },
          invitations: [
            { profileId: "b2", role: "player", status: "rejected" },
            { profileId: "b3", role: "player", status: "expired" },
          ],
        },
      ],
    };
    render(<TournamentSquadReviewPanel tournamentId="x" />);
    fireEvent.click(screen.getByRole("button", { name: "Approve Squad b" }));
    expect(screen.getByRole("alert").textContent).toMatch(/P2.*P3|ditolak.*kedaluwarsa/s);
    expect(screen.getByRole("alert").textContent).toMatch(/laporan roster/);
    expect(
      (screen.getByRole("button", { name: "Konfirmasi persetujuan" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("confirms pending invitations from the roster dialog without demanding a note", () => {
    state.data = {
      capacity: 8,
      approvedCount: 0,
      canReview: true,
      squads: [
        {
          ...squad("b", "draft"),
          readiness: { accepted: 1, total: 5, ready: false },
          invitations: [{ profileId: "b2", role: "player", status: "pending" }],
        },
      ],
    };
    render(<TournamentSquadReviewPanel tournamentId="x" />);
    fireEvent.click(screen.getByRole("button", { name: "Approve Squad b" }));
    expect(state.mutate).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText(/Admin mengonfirmasi atas nama pemain/)).toBeTruthy();
    expect(screen.getByText("P5", { exact: false, selector: "[role=dialog] li" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Konfirmasi persetujuan" }));
    expect(state.mutate).toHaveBeenCalledWith(expect.anything(), {
      squadId: "b",
      decision: "approve",
      confirmPending: true,
    });
  });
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
    expect(
      (screen.getByRole("button", { name: "Approve Teh" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it.each([
    ["Reject", "reject", "Konfirmasi penolakan"],
    ["Hold", "hold", "Konfirmasi penahanan"],
  ])("requires a reason in the %s dialog", (label, decision, confirm) => {
    state.data = {
      capacity: 8,
      approvedCount: 0,
      canReview: true,
      squads: [squad("b", "pending")],
    };
    render(<TournamentSquadReviewPanel tournamentId="x" />);
    fireEvent.click(screen.getByRole("button", { name: `${label} Squad b` }));
    const submit = screen.getByRole("button", { name: confirm }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Alasan"), { target: { value: " logo " } });
    fireEvent.click(submit);
    expect(state.mutate).toHaveBeenCalledWith(expect.anything(), {
      squadId: "b",
      decision,
      reason: "logo",
    });
  });
});
