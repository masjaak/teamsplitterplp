// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BracketBoardView } from "./BracketBoardView";
import type { BracketMatchRow } from "@/lib/brackets";

afterEach(() => cleanup());

function row(overrides: Partial<BracketMatchRow> = {}): BracketMatchRow {
  return {
    _id: "reset-match",
    bracketId: "stage-1",
    roomCode: "",
    matchKey: "de-gf-reset",
    tournamentMatchStatus: "conditional",
    round: 2,
    matchNumber: 7,
    teamAName: "Upper Champion",
    teamBName: "Lower Champion",
    status: "Upcoming",
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe("BracketBoardView canonical result actions", () => {
  it("hides result editing while a reset node is conditional", () => {
    render(
      <BracketBoardView
        matches={[row()]}
        players={[]}
        mode="admin"
        onEditMatch={vi.fn()}
        canEditMatch={() => false}
        suppressLegacyNotice
      />,
    );

    expect(screen.queryByRole("button", { name: "Edit Match 7 di Editor" })).toBeNull();
  });

  it("routes an authorized card action by stable match ID and strips it in public mode", () => {
    const edit = vi.fn();
    const props = {
      matches: [row({ tournamentMatchStatus: "scheduled", matchKey: "se-m3" })],
      players: [],
      onEditMatch: edit,
      canEditMatch: () => true,
      suppressLegacyNotice: true,
    };
    const view = render(<BracketBoardView {...props} mode="admin" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Match 7 di Editor" }));
    expect(edit).toHaveBeenCalledWith("reset-match");

    view.rerender(<BracketBoardView {...props} mode="public" />);
    expect(screen.queryByRole("button", { name: "Edit Match 7 di Editor" })).toBeNull();
  });
});
