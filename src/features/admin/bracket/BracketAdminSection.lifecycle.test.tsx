// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BracketMatchRow, BracketRow } from "@/lib/brackets";

const harness = vi.hoisted(() => ({ board: undefined as unknown, update: vi.fn(), reset: vi.fn(), bulk: vi.fn(), mvp: vi.fn(), audit: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock("convex/react", () => ({ useQuery: () => harness.board }));
vi.mock("@/lib/brackets", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/brackets")>(), updateMatchResult: harness.update, resetMatchResult: harness.reset, setMatchTimesBulk: harness.bulk, setMatchMvp: harness.mvp }));
vi.mock("@/lib/audit-log", () => ({ logAdminAction: harness.audit }));
vi.mock("sonner", () => ({ toast: { success: harness.success, error: harness.error } }));
vi.mock("@/components/bracket/BracketBoardView", () => ({ BracketBoardView: () => <div>Board fixture</div> }));
vi.mock("@/components/bracket/DoubleElimBoard", () => ({ DoubleElimBoard: () => <div>Double board fixture</div> }));
vi.mock("@/components/bracket/TeamLineupSheet", () => ({ TeamLineupSheet: () => null }));
vi.mock("@/components/bracket/TournamentBuilderPanel", () => ({ TournamentBuilderPanel: () => null }));
vi.mock("@/components/ui/soft-select", () => ({
  SoftSelect: ({ value, onValueChange, children, placeholder, disabled }: { value?: string; onValueChange: (value: string) => void; children: ReactNode; placeholder: string; disabled?: boolean }) =>
    <select aria-label={placeholder} value={value ?? ""} disabled={disabled} onChange={event => onValueChange(event.target.value)}><option value="" />{children}</select>,
  SoftSelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));

import { BracketAdminSection } from "./BracketAdminSection";
const props = { roomCode: "legacy-room", roomId: "legacy-room-id", roomTitle: "Legacy", splitResult: null, brandedSelection: [], players: [], actorLabel: "Bracket Admin", roomMatchAt: "2026-10-07T12:00:00.000Z", roomTz: "Asia/Jakarta" };
function board(id = "match-one", score = 1, format = "single_elimination") {
  const bracket: BracketRow = { _id: "bracket-one", roomCode: props.roomCode, title: "Legacy", mode: "random", status: "Active", tournamentFormat: format, createdAt: 1, updatedAt: 1 };
  const match: BracketMatchRow = { _id: id, bracketId: bracket._id, roomCode: props.roomCode, round: 1, matchNumber: 1, teamAName: "Alpha", teamBName: "Beta", teamAScore: score, teamBScore: 0, winnerTeamName: "Alpha", status: "Upcoming", createdAt: 1, updatedAt: 1 };
  return { bracket, matches: [match], standings: [] };
}
beforeEach(() => {
  harness.board = board(); window.localStorage.clear();
  for (const mock of [harness.update, harness.reset, harness.bulk, harness.mvp, harness.audit]) mock.mockReset().mockResolvedValue({ ok: true });
  harness.success.mockReset(); harness.error.mockReset();
});
afterEach(() => cleanup());
function scoreA() { return screen.getByPlaceholderText("Skor A") as HTMLInputElement; }

describe("Legacy bracket editor lifetimes", () => {
  it("preserves same-ID drafts across reactive result changes and resets a different match", () => {
    const view = render(<BracketAdminSection {...props} />);
    fireEvent.change(scoreA(), { target: { value: "3" } });
    harness.board = board("match-one", 7); view.rerender(<BracketAdminSection {...props} />);
    expect(scoreA().value).toBe("3");
    harness.board = board("match-two", 8); view.rerender(<BracketAdminSection {...props} />);
    expect(scoreA().value).toBe("8");
  });

  it("discards card drafts on board/editor switches while scheduling state remains mounted", () => {
    const view = render(<BracketAdminSection {...props} />);
    fireEvent.change(scoreA(), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("tab", { name: "Auto Jadwal" }));
    const input = document.querySelector('input[type="datetime-local"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "2026-10-08T20:00" } });
    fireEvent.click(screen.getByRole("tab", { name: "Bracket Board" }));
    expect(screen.queryByPlaceholderText("Skor A")).toBeNull();
    expect((document.querySelector('input[type="datetime-local"]') as HTMLInputElement).value).toBe("2026-10-08T20:00");
    fireEvent.click(screen.getByRole("tab", { name: "Editor" }));
    expect(scoreA().value).toBe("1");
    expect(window.localStorage.getItem("plp-schedule-mode-legacy-room")).toBe("auto");
    view.unmount(); render(<BracketAdminSection {...props} />);
    expect(screen.getByRole("tab", { name: "Auto Jadwal" }).getAttribute("aria-selected")).toBe("true");
    expect(harness.bulk).not.toHaveBeenCalled();
  });

  it("saves the edited result and audit without changing schedules", async () => {
    render(<BracketAdminSection {...props} />);
    fireEvent.change(scoreA(), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Result" }));
    await waitFor(() => expect(harness.success).toHaveBeenCalledWith("Hasil disimpan."));
    expect(harness.update).toHaveBeenCalledWith({ matchId: "match-one", teamAScore: 3, teamBScore: 0, winnerTeamName: "Alpha" });
    expect(harness.audit).toHaveBeenCalledWith(expect.objectContaining({ roomId: props.roomId, action: "match.result", actorLabel: props.actorLabel, targetId: "match-one" }));
    expect(scoreA().value).toBe("3"); expect(harness.bulk).not.toHaveBeenCalled();
  });

  it("retains the failed result draft and restores admission after rejection", async () => {
    harness.update.mockRejectedValue({ data: "Match dikunci." });
    render(<BracketAdminSection {...props} />);
    fireEvent.change(scoreA(), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Result" }));
    await waitFor(() => expect(harness.error).toHaveBeenCalledWith("Match dikunci."));
    expect(scoreA().value).toBe("3");
    expect((screen.getByRole("button", { name: "Save Result" }) as HTMLButtonElement).disabled).toBe(false);
    expect(harness.audit).not.toHaveBeenCalled(); expect(harness.bulk).not.toHaveBeenCalled();
  });

  it.each([["double_elimination", "Winner Bracket"], ["round_robin", "Standings belum tersedia."]])("composes the %s editor with the same match workflow", (format, heading) => {
    harness.board = board("match-one", 1, format);
    render(<BracketAdminSection {...props} />);
    expect(screen.getByText(heading)).not.toBeNull();
    expect(scoreA().value).toBe("1");
    expect(screen.getByRole("button", { name: "Save Result" })).not.toBeNull();
  });
});
