import type { Player } from "../../../lib/players";

export type PlayerFallbackSnapshot = {
  players: Player[];
  validCount: number;
};

export function createPlayerFallbackSnapshot(
  players: Player[],
  validCount: number,
): PlayerFallbackSnapshot {
  return {
    players,
    validCount,
  };
}
