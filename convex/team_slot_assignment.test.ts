import { describe, expect, it } from "vitest";
import {
  canAssignRoomPlayerToTeamSlot,
  canMoveRoomPlayerToReserve,
  CORE_TEAM_SLOT_ROLES,
  targetTeamExistsForSlotAssignment,
} from "./team_slot_assignment";

const READY = "Ready";
const CADANGAN = "Cadangan";

function player(
  overrides: Partial<{
    isValid: boolean;
    status: string;
    teamName?: string;
    assignedRole?: string;
  }> = {},
) {
  return {
    isValid: true,
    status: READY,
    teamName: undefined,
    assignedRole: undefined,
    ...overrides,
  };
}

describe("team slot assignment guards", () => {
  it("allows assigning an existing room player to an empty team slot", () => {
    const result = canAssignRoomPlayerToTeamSlot({
      player: player({ status: CADANGAN }),
      targetTeamName: "RRQ",
      targetRole: "Roamer",
      targetTeamExists: true,
      occupiedByOtherPlayer: false,
    });

    expect(result.allowed).toBe(true);
  });

  it("rejects non-core target roles so slot data stays compatible with split display", () => {
    const result = canAssignRoomPlayerToTeamSlot({
      player: player(),
      targetTeamName: "RRQ",
      targetRole: "Flex",
      targetTeamExists: true,
      occupiedByOtherPlayer: false,
    });

    expect(result.allowed).toBe(false);
    if (!result.allowed) expect(result.reason).toContain("Role slot");
  });

  it("rejects assignment when the target team does not exist yet", () => {
    const result = canAssignRoomPlayerToTeamSlot({
      player: player(),
      targetTeamName: "New Team",
      targetRole: "Jungler",
      targetTeamExists: false,
      occupiedByOtherPlayer: false,
    });

    expect(result.allowed).toBe(false);
    if (!result.allowed) expect(result.reason).toContain("Generate");
  });

  it("recognizes an empty visible team slot as an existing target team", () => {
    expect(
      targetTeamExistsForSlotAssignment({
        targetTeamName: "Ronda Midlane",
        playerTeamNames: [],
        knownTeamNames: ["Ronda Midlane"],
      }),
    ).toBe(true);
  });

  it("does not treat arbitrary unknown team names as assignable", () => {
    expect(
      targetTeamExistsForSlotAssignment({
        targetTeamName: "Unknown Team",
        playerTeamNames: ["Ronda Midlane"],
        knownTeamNames: ["Cicilan Savage"],
      }),
    ).toBe(false);
  });

  it("blocks two players occupying the same team role slot", () => {
    const result = canAssignRoomPlayerToTeamSlot({
      player: player({ status: CADANGAN }),
      targetTeamName: "EVOS",
      targetRole: "Midlaner",
      targetTeamExists: true,
      occupiedByOtherPlayer: true,
    });

    expect(result.allowed).toBe(false);
    if (!result.allowed) expect(result.reason).toContain("sudah terisi");
  });

  it("allows moving an assigned player to another empty slot", () => {
    const result = canAssignRoomPlayerToTeamSlot({
      player: player({ teamName: "RRQ", assignedRole: "Goldlaner" }),
      targetTeamName: "EVOS",
      targetRole: "Explaner",
      targetTeamExists: true,
      occupiedByOtherPlayer: false,
    });

    expect(result.allowed).toBe(true);
  });

  it("rejects invalid or excluded players", () => {
    for (const status of ["Batal", "No-show"]) {
      const result = canAssignRoomPlayerToTeamSlot({
        player: player({ status }),
        targetTeamName: "RRQ",
        targetRole: "Roamer",
        targetTeamExists: true,
        occupiedByOtherPlayer: false,
      });
      expect(result.allowed).toBe(false);
    }

    const invalid = canAssignRoomPlayerToTeamSlot({
      player: player({ isValid: false }),
      targetTeamName: "RRQ",
      targetRole: "Roamer",
      targetTeamExists: true,
      occupiedByOtherPlayer: false,
    });
    expect(invalid.allowed).toBe(false);
  });

  it("allows moving an assigned room player back to Cadangan", () => {
    const result = canMoveRoomPlayerToReserve({
      player: player({ teamName: "RRQ", assignedRole: "Roamer" }),
    });

    expect(result.allowed).toBe(true);
  });

  it("rejects reserve move for a player that is not assigned to a slot", () => {
    const result = canMoveRoomPlayerToReserve({
      player: player({ status: CADANGAN }),
    });

    expect(result.allowed).toBe(false);
  });

  it("keeps the public slot role contract at five MLBB core roles", () => {
    expect(CORE_TEAM_SLOT_ROLES).toEqual([
      "Roamer",
      "Jungler",
      "Midlaner",
      "Goldlaner",
      "Explaner",
    ]);
  });
});
