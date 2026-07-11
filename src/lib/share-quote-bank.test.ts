import { describe, expect, it } from "vitest";
import { ROLE_QUOTE_POOLS, CANONICAL_ROLES, getPlayerCardQuote } from "./share-quote-bank";

// State machine for the role-aware player-card quote selector:
//
//   Inputs (priority ladder, first non-empty wins):
//     assignedRole > main_role > secondary_role > "Flex"
//
//   Output:
//     One quote string from the pool that matches the resolved role.
//     "Flex" pool is the fallback when none of the form roles map
//     to a canonical role (Roamer / Jungler / Midlaner / Goldlaner
//     / Explaner).
//
//   Determinism:
//     Same (roomId, playerId, role) → same quote across reloads.
//     Different rooms can produce different quotes for the same
//     (player, role) pair — fresh seed per room.
//
//   Uniqueness within a room:
//     When `allPlayerIds` is provided AND playerId is in it, the
//     helper distributes quotes from the role pool by sorted index,
//     so siblings on the same role usually get distinct quotes.
//     When the role pool is smaller than the number of same-role
//     players, wraparound is allowed (rare on a 5-per-team mabar).

describe("ROLE_QUOTE_POOLS structure", () => {
  it("exposes one pool per canonical role plus Flex", () => {
    expect(Object.keys(ROLE_QUOTE_POOLS).sort()).toEqual([
      "Explaner",
      "Flex",
      "Goldlaner",
      "Jungler",
      "Midlaner",
      "Roamer",
    ]);
  });

  it("every pool contains at least 8 quotes (so room-uniqueness usually holds)", () => {
    for (const role of CANONICAL_ROLES) {
      expect(ROLE_QUOTE_POOLS[role].length).toBeGreaterThanOrEqual(8);
    }
    expect(ROLE_QUOTE_POOLS.Flex.length).toBeGreaterThanOrEqual(8);
  });

  it("every quote is non-empty and ≤ 60 characters", () => {
    for (const pool of Object.values(ROLE_QUOTE_POOLS)) {
      for (const q of pool) {
        expect(q.trim().length).toBeGreaterThan(0);
        expect(q.length).toBeLessThanOrEqual(60);
      }
    }
  });

  it("no duplicates within a single role pool", () => {
    for (const pool of Object.values(ROLE_QUOTE_POOLS)) {
      expect(new Set(pool).size).toBe(pool.length);
    }
  });
});

describe("getPlayerCardQuote — role priority", () => {
  const baseOpts = {
    roomId: "ROOM-A",
    playerId: "p_alice",
    nickname: "Alice",
  };

  it("uses assignedRole when present", () => {
    const q = getPlayerCardQuote({
      ...baseOpts,
      assignedRole: "Midlaner",
      mainRole: "Roamer",
      secondaryRole: "Jungler",
    });
    expect(ROLE_QUOTE_POOLS.Midlaner).toContain(q);
  });

  it("falls back to mainRole when assignedRole is empty", () => {
    const q = getPlayerCardQuote({
      ...baseOpts,
      assignedRole: "",
      mainRole: "Roamer",
      secondaryRole: "Jungler",
    });
    expect(ROLE_QUOTE_POOLS.Roamer).toContain(q);
  });

  it("falls back to secondaryRole when both above are empty", () => {
    const q = getPlayerCardQuote({
      ...baseOpts,
      assignedRole: "",
      mainRole: "",
      secondaryRole: "Jungler",
    });
    expect(ROLE_QUOTE_POOLS.Jungler).toContain(q);
  });

  it("uses Flex pool when no role is set", () => {
    const q = getPlayerCardQuote({
      ...baseOpts,
      assignedRole: "",
      mainRole: "",
      secondaryRole: "",
    });
    expect(ROLE_QUOTE_POOLS.Flex).toContain(q);
  });

  it("uses Flex pool for an unknown role string", () => {
    const q = getPlayerCardQuote({
      ...baseOpts,
      assignedRole: "Tank",
    });
    expect(ROLE_QUOTE_POOLS.Flex).toContain(q);
  });

  it("role lookup is case-insensitive", () => {
    const q = getPlayerCardQuote({
      ...baseOpts,
      assignedRole: "midlaner",
    });
    expect(ROLE_QUOTE_POOLS.Midlaner).toContain(q);
  });
});

describe("getPlayerCardQuote — determinism", () => {
  it("same (room, player, role) → same quote across calls", () => {
    const opts = {
      roomId: "R1",
      playerId: "p_x",
      assignedRole: "Roamer",
    };
    expect(getPlayerCardQuote(opts)).toBe(getPlayerCardQuote(opts));
  });

  it("different rooms can give the same player a different quote", () => {
    const a = getPlayerCardQuote({
      roomId: "R1",
      playerId: "p_x",
      assignedRole: "Roamer",
    });
    const b = getPlayerCardQuote({
      roomId: "R2",
      playerId: "p_x",
      assignedRole: "Roamer",
    });
    // High-prob different (depends on seed; deterministic in the
    // helper). With a small pool wraparound exists, but for
    // distinct seeds we expect different output here.
    expect(a).not.toBe(b);
  });

  it("missing room/player still returns a valid quote", () => {
    const q = getPlayerCardQuote({
      roomId: "",
      playerId: "",
      nickname: "",
      assignedRole: "Jungler",
    });
    expect(ROLE_QUOTE_POOLS.Jungler).toContain(q);
  });
});

describe("getPlayerCardQuote — uniqueness within a room (same role)", () => {
  it("when allPlayerIds is passed, multiple Midlaner players usually get distinct quotes", () => {
    // Mabar reality: each team has at most one player per canonical
    // role, so collisions only happen across teams. With ~6 teams =
    // up to 6 Midlaners. Pool is at least 8 entries → all distinct
    // expected.
    const ids = Array.from({ length: 6 }, (_, i) => `p_mid_${i}`);
    const quotes = ids.map((id) =>
      getPlayerCardQuote({
        roomId: "TUESDAY",
        playerId: id,
        assignedRole: "Midlaner",
        allPlayerIds: ids,
      }),
    );
    expect(new Set(quotes).size).toBe(6);
    for (const q of quotes) {
      expect(ROLE_QUOTE_POOLS.Midlaner).toContain(q);
    }
  });

  it("input order of allPlayerIds does not change the assignment", () => {
    const ids = ["p_a", "p_b", "p_c"];
    const reversed = [...ids].reverse();
    const a = getPlayerCardQuote({
      roomId: "R",
      playerId: "p_b",
      assignedRole: "Roamer",
      allPlayerIds: ids,
    });
    const b = getPlayerCardQuote({
      roomId: "R",
      playerId: "p_b",
      assignedRole: "Roamer",
      allPlayerIds: reversed,
    });
    expect(a).toBe(b);
  });
});
