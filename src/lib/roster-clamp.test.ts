import { describe, expect, it } from "vitest";
import { clampActiveRoster } from "./roster-clamp";
import type { Player } from "./players";

// State machine for the active-match-roster clamp:
//
//   States:    EmptyData, Healthy (<=5), Overfull (>5)
//
//   Event:     clampActiveRoster(players, max?)
//
//   Transitions / outputs:
//     EmptyData  → { active: [], overflow: [] }
//     Healthy    → { active: players, overflow: [] }   (no-op)
//     Overfull   → { active: players[0..4], overflow: players[5..] }
//
//   Ordering invariant:
//     "Active" players are the first 5 by registration time
//     (created_at ascending). Stable across reloads — running the
//     clamp twice on the same data gives the same `active` slice.
//
// Why this exists:
// The team-splitter is correct (proven by team-splitter.test.ts) and
// admin's regenerate flow now clears stale assignments. But OLD data
// — rooms split before the regenerate fix landed — may already have
// 6+ players sharing one teamName. The Jadwal Match active roster
// must show exactly 5 per side regardless. This helper is the
// rendering-time safety net.

let _id = 0;
function p(opts: {
  team_name?: string;
  created_at?: string;
  nickname?: string;
} = {}): Player {
  _id += 1;
  return {
    id: `p${_id}`,
    name: `Name${_id}`,
    nickname: opts.nickname ?? `nick${_id}`,
    main_role: "Midlaner",
    secondary_role: null,
    rank: "Mythic",
    status: "Ready",
    is_valid: true,
    created_at: opts.created_at ?? new Date(2026, 0, _id).toISOString(),
    updated_at: opts.created_at ?? new Date(2026, 0, _id).toISOString(),
    team_name: opts.team_name ?? "",
    assigned_role: "",
  };
}

describe("clampActiveRoster — defensive 5-player cap on match display", () => {
  it("EmptyData → returns empty active and overflow", () => {
    const result = clampActiveRoster([]);
    expect(result.active).toEqual([]);
    expect(result.overflow).toEqual([]);
  });

  it("Healthy (5 players) → all in active, none in overflow", () => {
    const players = [p(), p(), p(), p(), p()];
    const result = clampActiveRoster(players);
    expect(result.active).toHaveLength(5);
    expect(result.overflow).toHaveLength(0);
  });

  it("Healthy (3 players) → all in active, none in overflow", () => {
    const players = [p(), p(), p()];
    const result = clampActiveRoster(players);
    expect(result.active).toHaveLength(3);
    expect(result.overflow).toHaveLength(0);
  });

  it("Overfull (6 players) — exact regression — keeps first 5 by created_at", () => {
    // The exact bug from the user's report: a team with 6 players.
    // Clamp must keep 5, push the 6th to overflow.
    const earliest = p({ created_at: "2026-01-01T00:00:00Z", nickname: "P1" });
    const next = p({ created_at: "2026-01-02T00:00:00Z", nickname: "P2" });
    const mid1 = p({ created_at: "2026-01-03T00:00:00Z", nickname: "P3" });
    const mid2 = p({ created_at: "2026-01-04T00:00:00Z", nickname: "P4" });
    const mid3 = p({ created_at: "2026-01-05T00:00:00Z", nickname: "P5" });
    const sixth = p({ created_at: "2026-01-06T00:00:00Z", nickname: "P6" });
    // Pass them in reverse to prove sort works.
    const players = [sixth, mid3, mid2, mid1, next, earliest];
    const result = clampActiveRoster(players);
    expect(result.active).toHaveLength(5);
    expect(result.overflow).toHaveLength(1);
    expect(result.active.map((x) => x.nickname)).toEqual([
      "P1",
      "P2",
      "P3",
      "P4",
      "P5",
    ]);
    expect(result.overflow[0].nickname).toBe("P6");
  });

  it("Overfull (8 players) → 5 active, 3 overflow", () => {
    const players = Array.from({ length: 8 }, (_, i) =>
      p({ created_at: `2026-01-0${i + 1}T00:00:00Z` }),
    );
    const result = clampActiveRoster(players);
    expect(result.active).toHaveLength(5);
    expect(result.overflow).toHaveLength(3);
  });

  it("idempotent — running clamp twice gives the same active slice", () => {
    const players = Array.from({ length: 7 }, () => p());
    const a = clampActiveRoster(players);
    const b = clampActiveRoster(a.active);
    expect(b.active.map((x) => x.id)).toEqual(a.active.map((x) => x.id));
    expect(b.overflow).toEqual([]);
  });

  it("does not mutate the input array order", () => {
    const players = [p(), p(), p(), p(), p(), p()];
    const before = players.map((x) => x.id);
    clampActiveRoster(players);
    const after = players.map((x) => x.id);
    expect(after).toEqual(before);
  });

  it("custom max parameter is respected (defensive: not just hard-coded 5)", () => {
    const players = Array.from({ length: 8 }, () => p());
    const result = clampActiveRoster(players, 3);
    expect(result.active).toHaveLength(3);
    expect(result.overflow).toHaveLength(5);
  });

  it("rejects max <= 0 — invalid transition", () => {
    expect(() => clampActiveRoster([p()], 0)).toThrow();
    expect(() => clampActiveRoster([p()], -1)).toThrow();
  });
});
