// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TournamentGenerationPreview } from "./TournamentGenerationPreview";
import type { TeamGenerationPreview } from "./team-generation-types";

afterEach(cleanup);

const player = (id: string, nickname: string) => ({
  playerId: id,
  nickname,
  displayName: nickname,
  rank: "Mythic",
  rankStars: 0,
  assignedRole: "Tank",
  fallbackUsed: false,
});

const preview = {
  fingerprint: "f1",
  teamCount: 2,
  assignedPlayerCount: 4,
  scoreGap: 10,
  warnings: [],
  teams: [
    {
      teamIndex: 0,
      teamName: "Alpha",
      teamIdentity: 0,
      scoreGapFromAverage: 5,
      players: [player("a1", "Ari"), player("a2", "Budi")],
    },
    {
      teamIndex: 1,
      teamName: "Bravo",
      teamIdentity: 0,
      scoreGapFromAverage: 5,
      players: [player("b1", "Caca"), player("b2", "Dodi")],
    },
  ],
} as unknown as TeamGenerationPreview;

function renderPreview(onSwapPlayers = vi.fn(async () => {})) {
  render(
    <TournamentGenerationPreview
      preview={preview}
      loading={false}
      saving={false}
      onSwapPlayers={onSwapPlayers}
      onApprove={() => {}}
      onCancel={() => {}}
    />,
  );
  return onSwapPlayers;
}

// Team board: every roster visible; tap a player, then a player on another team, to swap.
describe("team board tap-to-swap", () => {
  it("shows every team roster without expanding", () => {
    renderPreview();
    for (const name of ["Ari", "Budi", "Caca", "Dodi"]) expect(screen.getByText(name)).toBeTruthy();
  });

  it("swaps two players from different teams", () => {
    const swap = renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /Ari/ }));
    expect(screen.getByRole("button", { name: /Ari/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Dodi/ }));
    expect(swap).toHaveBeenCalledWith("a1", "b2");
  });

  it("re-selects instead of swapping within one team, and deselects on second tap", () => {
    const swap = renderPreview();
    fireEvent.click(screen.getByRole("button", { name: /Ari/ }));
    fireEvent.click(screen.getByRole("button", { name: /Budi/ }));
    expect(swap).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Budi/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Budi/ }));
    expect(screen.getByRole("button", { name: /Budi/ }).getAttribute("aria-pressed")).toBe("false");
  });
});
