import { describe, expect, it } from "vitest";
import { roomCapacityLabel } from "./room-capacity";

// Primary capacity unit: squads for squad events, player slots otherwise.
describe("roomCapacityLabel", () => {
  it("uses squads when the room hosts a squad event", () => {
    expect(roomCapacityLabel({ maxPlayers: 40, squadCapacity: 8, approvedSquads: 3 }, 12)).toBe("3 dari 8 squad disetujui");
  });
  it("uses player slots otherwise", () => {
    expect(roomCapacityLabel({ maxPlayers: 10 }, 4)).toBe("4 dari 10 slot terisi");
  });
});
