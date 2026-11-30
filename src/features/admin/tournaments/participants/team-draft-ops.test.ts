import { describe, expect, it } from "vitest";
import {
  emptyDraft,
  moveDraftPlayer,
  randomDraft,
  swapDraftPlayers,
  toggleCaptain,
} from "./team-draft-ops";

// Draft ops never lose or duplicate a player; a moved captain stops being captain.
const draft = [
  { teamIndex: 1, playerIds: ["a", "b"], captainPlayerId: "a" },
  { teamIndex: 2, playerIds: ["c"] },
];

describe("team draft ops", () => {
  it("creates N empty teams", () => {
    expect(emptyDraft(2)).toEqual([
      { teamIndex: 1, playerIds: [] },
      { teamIndex: 2, playerIds: [] },
    ]);
  });
  it("moves a player to another team or to the pool and clears a moved captain", () => {
    const moved = moveDraftPlayer(draft, "a", 2);
    expect(moved[0]).toEqual({ teamIndex: 1, playerIds: ["b"], captainPlayerId: undefined });
    expect(moved[1].playerIds).toEqual(["c", "a"]);
    expect(moveDraftPlayer(draft, "c", null)[1].playerIds).toEqual([]);
    expect(moveDraftPlayer(draft, "z", 1)[0].playerIds).toEqual(["a", "b", "z"]);
  });
  it("swaps two players across teams, or a team player with a pool player", () => {
    const swapped = swapDraftPlayers(draft, "b", "c");
    expect(swapped[0].playerIds).toEqual(["a", "c"]);
    expect(swapped[1].playerIds).toEqual(["b"]);
    expect(swapDraftPlayers(draft, "b", "z")[0].playerIds).toEqual(["a", "z"]);
  });
  it("toggles the captain", () => {
    expect(toggleCaptain(draft, 1, "b")[0].captainPlayerId).toBe("b");
    expect(toggleCaptain(draft, 1, "a")[0].captainPlayerId).toBeUndefined();
  });
  it("random fill spreads every player once across team slots", () => {
    const result = randomDraft(["a", "b", "c", "d", "e"], 2, 2, () => 0.5);
    const placed = result.flatMap((t) => t.playerIds);
    expect(result.map((t) => t.playerIds.length)).toEqual([2, 2]);
    expect(new Set(placed).size).toBe(4);
  });
});
