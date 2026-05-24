import { describe, expect, it } from "vitest";
import {
  QUOTE_BANK,
  getPlayerCardQuote,
} from "./share-quote-bank";

// State machine for the player-card quote selector:
//
//   Inputs:
//     roomId         — stable seed key for the room
//     playerId       — stable identity for the player
//     nickname?      — fallback identity when playerId is missing
//     allPlayerIds?  — if provided, helper distributes quotes so each
//                      player in the room gets a UNIQUE quote
//                      (assuming roster ≤ 100). Order-insensitive
//                      (sorted internally) so the same player keeps
//                      the same quote even if the input order shuffles.
//
//   Output:
//     One quote string from QUOTE_BANK.
//
//   Determinism:
//     Same (roomId, playerId) → same quote across reloads.
//     Different rooms can produce different quotes for the same
//     player — fresh seed per room.
//
//   Fallback ladder:
//     1. If allPlayerIds present + playerId is in it: shuffled-quote
//        slot at sorted index.
//     2. Otherwise: hash-based single-slot selection.
//     3. Empty bank or any failure: QUOTE_BANK[0].

describe("QUOTE_BANK", () => {
  it("contains exactly 100 quotes", () => {
    expect(QUOTE_BANK).toHaveLength(100);
  });

  it("every quote is non-empty and ≤ 60 characters", () => {
    for (const q of QUOTE_BANK) {
      expect(q.trim().length).toBeGreaterThan(0);
      expect(q.length).toBeLessThanOrEqual(60);
    }
  });

  it("includes a few canonical lines exactly as specified", () => {
    expect(QUOTE_BANK[0]).toBe("Rotasi dulu, ego nanti.");
    expect(QUOTE_BANK[13]).toBe("Lord sebelum subuh.");
    expect(QUOTE_BANK[31]).toBe("Buka map, bukan buka masalah.");
    expect(QUOTE_BANK[99]).toBe("Siap war, siap disalahin.");
  });

  it("has no duplicate entries", () => {
    expect(new Set(QUOTE_BANK).size).toBe(QUOTE_BANK.length);
  });
});

describe("getPlayerCardQuote — determinism", () => {
  it("same room + same player → same quote across calls", () => {
    const opts = { roomId: "MABAR-001", playerId: "p_abc", nickname: "x" };
    expect(getPlayerCardQuote(opts)).toBe(getPlayerCardQuote(opts));
  });

  it("same input but different roomId can produce a different quote", () => {
    const a = getPlayerCardQuote({
      roomId: "MABAR-001",
      playerId: "p_abc",
    });
    const b = getPlayerCardQuote({
      roomId: "MABAR-002",
      playerId: "p_abc",
    });
    // Probabilistic — at most a 1% collision under fair hashing,
    // but we control inputs so we know they differ for these specific
    // strings. If this ever flakes after a hash change, swap the
    // strings rather than weaken the assertion.
    expect(a).not.toBe(b);
  });

  it("same room + different players → different quotes (probabilistic)", () => {
    const a = getPlayerCardQuote({
      roomId: "MABAR-001",
      playerId: "p_alice",
    });
    const b = getPlayerCardQuote({
      roomId: "MABAR-001",
      playerId: "p_bob",
    });
    expect(a).not.toBe(b);
  });
});

describe("getPlayerCardQuote — unique distribution within a room", () => {
  it("when allPlayerIds is provided, every player in the room gets a UNIQUE quote (n ≤ 100)", () => {
    const ids = Array.from({ length: 30 }, (_, i) => `p${i}`);
    const quotes = ids.map((id) =>
      getPlayerCardQuote({
        roomId: "TUESDAY",
        playerId: id,
        allPlayerIds: ids,
      }),
    );
    expect(new Set(quotes).size).toBe(30);
  });

  it("input order of allPlayerIds does not change the assignment", () => {
    const ids = ["p_alice", "p_bob", "p_carol"];
    const reversed = [...ids].reverse();
    const a = getPlayerCardQuote({
      roomId: "R1",
      playerId: "p_bob",
      allPlayerIds: ids,
    });
    const b = getPlayerCardQuote({
      roomId: "R1",
      playerId: "p_bob",
      allPlayerIds: reversed,
    });
    expect(a).toBe(b);
  });

  it("when n > 100, repeats are allowed (no crash) and all quotes still valid", () => {
    const ids = Array.from({ length: 105 }, (_, i) => `p${i}`);
    const quotes = ids.map((id) =>
      getPlayerCardQuote({
        roomId: "BIG",
        playerId: id,
        allPlayerIds: ids,
      }),
    );
    expect(quotes).toHaveLength(105);
    // Some duplicates expected (105 > 100), but every quote still
    // comes from the bank.
    for (const q of quotes) {
      expect(QUOTE_BANK).toContain(q);
    }
    // The set of distinct quotes must be exactly 100 — meaning the
    // shuffled bank was fully covered before any wraparound.
    expect(new Set(quotes).size).toBe(100);
  });

  it("playerId not in allPlayerIds → falls back to hash-based selection", () => {
    const others = ["other1", "other2"];
    const quote = getPlayerCardQuote({
      roomId: "R",
      playerId: "ghost",
      allPlayerIds: others,
    });
    expect(QUOTE_BANK).toContain(quote);
  });
});

describe("getPlayerCardQuote — fallbacks", () => {
  it("missing playerId → uses nickname for hashing", () => {
    const a = getPlayerCardQuote({
      roomId: "R",
      playerId: "",
      nickname: "DaddyMissWar",
    });
    const b = getPlayerCardQuote({
      roomId: "R",
      playerId: "",
      nickname: "DaddyMissWar",
    });
    expect(a).toBe(b);
    expect(QUOTE_BANK).toContain(a);
  });

  it("missing everything → still returns a quote (does not crash)", () => {
    const q = getPlayerCardQuote({
      roomId: "",
      playerId: "",
      nickname: "",
    });
    expect(QUOTE_BANK).toContain(q);
  });
});
