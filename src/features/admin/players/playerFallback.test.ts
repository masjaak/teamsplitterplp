import { describe, expect, it } from "vitest";
import { createPlayerFallbackSnapshot } from "./playerFallback";
import type { Player } from "../../../lib/players";

function player(overrides: Partial<Player> = {}): Player {
  return {
    id: "player_1",
    name: "Test Jungler Visible",
    nickname: "visiblejungler",
    main_role: "Jungler",
    secondary_role: "Goldlaner",
    rank: "Mythical Immortal",
    rank_stars: 120,
    status: "Ready",
    is_valid: true,
    created_at: "2026-06-29T00:00:00.000Z",
    updated_at: "2026-06-29T00:00:01.000Z",
    team_name: "",
    assigned_role: "",
    ...overrides,
  };
}

describe("admin player fallback snapshot", () => {
  it("keeps a newly-added valid manual player visible in the roster cache", () => {
    const snapshot = createPlayerFallbackSnapshot([player()], 1);

    expect(snapshot.validCount).toBe(1);
    expect(snapshot.players).toEqual([
      expect.objectContaining({
        id: "player_1",
        name: "Test Jungler Visible",
        nickname: "visiblejungler",
        main_role: "Jungler",
        secondary_role: "Goldlaner",
        rank: "Mythical Immortal",
        rank_stars: 120,
        status: "Ready",
        is_valid: true,
      }),
    ]);
  });

  it("does not hide Cadangan manual players from the default all roster", () => {
    const snapshot = createPlayerFallbackSnapshot(
      [player({ id: "player_2", status: "Cadangan" })],
      1,
    );

    expect(snapshot.players[0]).toEqual(
      expect.objectContaining({
        id: "player_2",
        status: "Cadangan",
        is_valid: true,
      }),
    );
  });
});
