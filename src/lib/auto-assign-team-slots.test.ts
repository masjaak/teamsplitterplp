import { describe, expect, it } from "vitest";
import { planAutoAssignRoomPlayersToTeamSlots } from "./auto-assign-team-slots";
import type { Player } from "./players";
import type { SplitResult } from "./team-splitter";

function player(overrides: Partial<Player> = {}): Player {
  return {
    id: "p-" + Math.random(),
    name: "Player",
    nickname: "player",
    main_role: "Roamer",
    secondary_role: null,
    rank: "Mythic",
    status: "Ready",
    is_valid: true,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    team_name: "",
    assigned_role: "",
    ...overrides,
  };
}

function resultWithOneTeam(slotPlayer: Player | null = null): SplitResult {
  return {
    teams: [
      {
        index: 1,
        note: "",
        slots: [
          { role: "Roamer", player: slotPlayer, forced: false },
          { role: "Jungler", player: null, forced: false },
          { role: "Midlaner", player: null, forced: false },
          { role: "Goldlaner", player: null, forced: false },
          { role: "Explaner", player: null, forced: false },
        ],
      },
    ],
    waitingList: [],
  };
}

describe("planAutoAssignRoomPlayersToTeamSlots", () => {
  it("returns a clear no-slot result when no team slots exist", () => {
    const plan = planAutoAssignRoomPlayersToTeamSlots({
      result: null,
      teamNames: [],
      players: [player({ id: "p1" })],
    });

    expect(plan.assignments).toEqual([]);
    expect(plan.message).toBe("Buat struktur bracket dulu sebelum auto assign.");
  });

  it("assigns one eligible player into the first empty visible slot", () => {
    const plan = planAutoAssignRoomPlayersToTeamSlots({
      result: resultWithOneTeam(),
      teamNames: ["Ronda Midlane"],
      players: [player({ id: "p1", main_role: "Roamer" })],
    });

    expect(plan.assignments).toEqual([
      { playerId: "p1", teamName: "Ronda Midlane", assignedRole: "Roamer" },
    ]);
  });

  it("allows manual-added Cadangan players to be auto assigned", () => {
    const plan = planAutoAssignRoomPlayersToTeamSlots({
      result: resultWithOneTeam(),
      teamNames: ["Ronda Midlane"],
      players: [player({ id: "cad-1", status: "Cadangan", main_role: "Roamer" })],
    });

    expect(plan.assignments.map((a) => a.playerId)).toEqual(["cad-1"]);
  });

  it("does not assign invalid players", () => {
    const plan = planAutoAssignRoomPlayersToTeamSlots({
      result: resultWithOneTeam(),
      teamNames: ["Ronda Midlane"],
      players: [player({ id: "bad", is_valid: false })],
    });

    expect(plan.assignments).toEqual([]);
    expect(plan.message).toBe("Tidak ada player valid yang bisa di-auto assign.");
  });

  it("does not move already assigned players", () => {
    const plan = planAutoAssignRoomPlayersToTeamSlots({
      result: resultWithOneTeam(),
      teamNames: ["Ronda Midlane"],
      players: [player({ id: "assigned", team_name: "Existing", assigned_role: "Roamer" })],
    });

    expect(plan.assignments).toEqual([]);
  });

  it("does not overwrite occupied slots", () => {
    const occupied = player({
      id: "occupied",
      team_name: "Ronda Midlane",
      assigned_role: "Roamer",
    });
    const plan = planAutoAssignRoomPlayersToTeamSlots({
      result: resultWithOneTeam(occupied),
      teamNames: ["Ronda Midlane"],
      players: [occupied, player({ id: "next", main_role: "Roamer" })],
    });

    expect(plan.assignments).toEqual([
      { playerId: "next", teamName: "Ronda Midlane", assignedRole: "Jungler" },
    ]);
  });
});
