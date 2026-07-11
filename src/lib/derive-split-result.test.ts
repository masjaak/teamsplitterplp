import { describe, expect, it } from "vitest";
import { deriveSplitResultFromPlayers } from "./derive-split-result";
import { findBrandedTeamByName } from "./branded-teams";
import type { Player } from "./players";

// Pure helper that REBUILDS a SplitResult-shaped view from already-
// persisted player rows (player.team_name + player.assigned_role).
// Used after a page refresh so the admin's "Hasil Split Team" view
// stays populated without re-running the random splitter.
//
// Critical invariants:
//   - Never calls splitTeams (no randomization).
//   - Returns null when no players have team_name set (nothing
//     persisted yet → admin should click Split Team to start fresh).
//   - Deterministic given the same players input.

function p(over: Partial<Player> = {}): Player {
  return {
    id: "p-" + Math.random(),
    name: "X",
    nickname: "X",
    main_role: "Roamer",
    secondary_role: null,
    rank: "Mythic",
    status: "Ready",
    is_valid: true,
    created_at: "",
    updated_at: "",
    team_name: "",
    assigned_role: "",
    ...over,
  };
}

function fiveOnTeam(name: string): Player[] {
  const roles = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"];
  return roles.map((r, i) =>
    p({
      id: `${name}-${i}`,
      nickname: `${name}-${i}`,
      team_name: name,
      assigned_role: r,
      main_role: r as Player["main_role"],
    }),
  );
}

describe("deriveSplitResultFromPlayers", () => {
  it("returns null when no player has team_name (fresh room)", () => {
    expect(deriveSplitResultFromPlayers([])).toBeNull();
    expect(
      deriveSplitResultFromPlayers([
        p({ id: "1", nickname: "a" }),
        p({ id: "2", nickname: "b" }),
      ]),
    ).toBeNull();
  });

  it("returns null when only invalid players have team_name", () => {
    // Soft-deleted rows shouldn't trigger a phantom team.
    expect(
      deriveSplitResultFromPlayers([
        p({ id: "1", team_name: "RM", is_valid: false }),
      ]),
    ).toBeNull();
  });

  it("rebuilds 1 team from 5 players persisted on the same team", () => {
    const players = fiveOnTeam("Ronda Midlane");
    const out = deriveSplitResultFromPlayers(players);
    expect(out).not.toBeNull();
    expect(out!.result.teams).toHaveLength(1);
    expect(out!.result.teams[0].slots).toHaveLength(5);
    // All 5 slots filled in CORE_ROLES order:
    expect(out!.result.teams[0].slots.map((s) => s.role)).toEqual([
      "Roamer",
      "Jungler",
      "Midlaner",
      "Goldlaner",
      "Explaner",
    ]);
    expect(
      out!.result.teams[0].slots.every((s) => s.player !== null),
    ).toBe(true);
    // brandedSelection contains the resolved branded record for this team:
    expect(out!.brandedSelection).toHaveLength(1);
    expect(out!.brandedSelection[0]).toEqual(
      findBrandedTeamByName("Ronda Midlane"),
    );
  });

  it("rebuilds 2 teams from 10 players persisted across both", () => {
    const players = [
      ...fiveOnTeam("Ronda Midlane"),
      ...fiveOnTeam("Cicilan Savage"),
    ];
    const out = deriveSplitResultFromPlayers(players);
    expect(out!.result.teams).toHaveLength(2);
    expect(out!.brandedSelection).toHaveLength(2);
    // Indices are 1..N in the order teams appear in brandedSelection:
    expect(out!.result.teams[0].index).toBe(1);
    expect(out!.result.teams[1].index).toBe(2);
  });

  it("places players matching slot role; missing roles leave slots empty", () => {
    // 3 of the 5 players assigned, 2 slots stay empty.
    const players = [
      p({ id: "1", team_name: "RM", assigned_role: "Roamer" }),
      p({ id: "2", team_name: "RM", assigned_role: "Midlaner" }),
      p({ id: "3", team_name: "RM", assigned_role: "Goldlaner" }),
    ];
    const out = deriveSplitResultFromPlayers(players);
    const team = out!.result.teams[0];
    expect(team.slots.map((s) => (s.player ? s.player.id : null))).toEqual([
      "1",
      null,
      "2",
      "3",
      null,
    ]);
  });

  it("Cadangan-style players (is_valid, no team_name) end up in waitingList", () => {
    const players = [
      ...fiveOnTeam("Ronda Midlane"),
      p({ id: "cad-1", nickname: "spare", team_name: "" }),
      p({ id: "cad-2", nickname: "spare2", team_name: "" }),
    ];
    const out = deriveSplitResultFromPlayers(players);
    expect(out!.result.waitingList.map((p) => p.id)).toEqual([
      "cad-1",
      "cad-2",
    ]);
  });

  it("invalid players are dropped entirely (not in teams or waitingList)", () => {
    const players = [
      ...fiveOnTeam("Ronda Midlane"),
      p({
        id: "ghost",
        nickname: "ghost",
        team_name: "Ronda Midlane",
        assigned_role: "Flex",
        is_valid: false,
      }),
    ];
    const out = deriveSplitResultFromPlayers(players);
    expect(out!.result.teams[0].slots.every((s) => s.player?.id !== "ghost"))
      .toBe(true);
    expect(out!.result.waitingList.find((p) => p.id === "ghost")).toBeUndefined();
  });

  it("players with assigned_role outside CORE_ROLES (e.g. 'Flex') stay attached but slot stays open", () => {
    // Splitter never persists 'Flex' as assigned_role today, but
    // defensive: legacy or hand-edited rows must not crash.
    const players = [
      p({ id: "1", team_name: "RM", assigned_role: "Flex" }),
    ];
    const out = deriveSplitResultFromPlayers(players);
    // No CORE slot match → all 5 slots remain empty for this team:
    const team = out!.result.teams[0];
    expect(team.slots.every((s) => s.player === null)).toBe(true);
  });

  it("deterministic across calls (no randomization)", () => {
    const players = [
      ...fiveOnTeam("Ronda Midlane"),
      ...fiveOnTeam("Cicilan Savage"),
    ];
    const a = deriveSplitResultFromPlayers(players);
    const b = deriveSplitResultFromPlayers(players);
    expect(a!.result.teams.map((t) => t.index)).toEqual(
      b!.result.teams.map((t) => t.index),
    );
    expect(a!.brandedSelection.map((b) => b.name)).toEqual(
      b!.brandedSelection.map((b) => b.name),
    );
  });

  it("does not mutate input array order", () => {
    const players = [...fiveOnTeam("RM"), ...fiveOnTeam("PSG")];
    const before = players.map((p) => p.id);
    deriveSplitResultFromPlayers(players);
    expect(players.map((p) => p.id)).toEqual(before);
  });
});
