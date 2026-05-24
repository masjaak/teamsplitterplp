import { describe, expect, it } from "vitest";
import {
  EXCLUDED_FROM_ACTIVE_STATUSES,
  derivePromotionRole,
  getActivePlayers,
  isExcludedFromActive,
} from "./player-status";
import type { Player } from "./players";

// State machine for player operational status (Tuesday-ready):
//
//   Ready / Tentative / Cadangan  → eligible for active roster
//   Batal / No-show               → excluded from active roster
//                                   (player record kept; admin only)
//
// derivePromotionRole picks the assigned role for a Cadangan being
// promoted into a team that lost a player. Priority:
//   1. cadangan.main_role === missingRole              → missingRole
//   2. cadangan.secondary_role === missingRole         → missingRole
//   3. cadangan.main_role (any role)                   → main_role
//   4. cadangan.secondary_role (any role)              → secondary_role
//   5. "Flex"                                          → 'Flex'

let _id = 0;
function p(opts: Partial<Player> = {}): Player {
  _id += 1;
  return {
    id: opts.id ?? `p${_id}`,
    name: opts.name ?? `Name${_id}`,
    nickname: opts.nickname ?? `nick${_id}`,
    main_role: opts.main_role ?? "Midlaner",
    secondary_role: opts.secondary_role ?? null,
    rank: opts.rank ?? "Mythic",
    status: opts.status ?? "Ready",
    is_valid: opts.is_valid ?? true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    team_name: opts.team_name ?? "",
    assigned_role: opts.assigned_role ?? "",
  };
}

describe("isExcludedFromActive", () => {
  it("Batal and No-show are excluded", () => {
    expect(isExcludedFromActive("Batal")).toBe(true);
    expect(isExcludedFromActive("No-show")).toBe(true);
  });

  it("Ready / Tentative / Cadangan are NOT excluded (active-eligible)", () => {
    expect(isExcludedFromActive("Ready")).toBe(false);
    expect(isExcludedFromActive("Tentative")).toBe(false);
    expect(isExcludedFromActive("Cadangan")).toBe(false);
  });

  it("unknown status falls through to NOT excluded (defensive)", () => {
    // Old data with no status field, or a future status we don't
    // know yet, defaults to active-eligible — never silently drops.
    expect(isExcludedFromActive("")).toBe(false);
    expect(isExcludedFromActive("Sleeping")).toBe(false);
  });

  it("EXCLUDED_FROM_ACTIVE_STATUSES contains exactly Batal and No-show", () => {
    expect([...EXCLUDED_FROM_ACTIVE_STATUSES].sort()).toEqual([
      "Batal",
      "No-show",
    ]);
  });
});

describe("getActivePlayers", () => {
  it("filters out Batal and No-show", () => {
    const players = [
      p({ id: "a", status: "Ready" }),
      p({ id: "b", status: "Batal" }),
      p({ id: "c", status: "Cadangan" }),
      p({ id: "d", status: "No-show" }),
      p({ id: "e", status: "Tentative" }),
    ];
    const out = getActivePlayers(players);
    expect(out.map((x) => x.id).sort()).toEqual(["a", "c", "e"]);
  });

  it("does not mutate the input array", () => {
    const players = [
      p({ status: "Ready" }),
      p({ status: "Batal" }),
    ];
    const before = players.map((x) => x.id);
    getActivePlayers(players);
    const after = players.map((x) => x.id);
    expect(after).toEqual(before);
  });

  it("empty input → empty output", () => {
    expect(getActivePlayers([])).toEqual([]);
  });
});

describe("derivePromotionRole", () => {
  const cad = (main: string, secondary: string | null = null) =>
    p({
      status: "Cadangan",
      main_role: main as Player["main_role"],
      secondary_role: secondary as Player["secondary_role"],
    });

  it("uses missingRole when cadangan's main_role matches", () => {
    expect(derivePromotionRole("Midlaner", cad("Midlaner", "Roamer"))).toBe(
      "Midlaner",
    );
  });

  it("uses missingRole when cadangan's secondary_role matches", () => {
    expect(derivePromotionRole("Midlaner", cad("Roamer", "Midlaner"))).toBe(
      "Midlaner",
    );
  });

  it("falls back to cadangan main_role when neither matches", () => {
    expect(derivePromotionRole("Goldlaner", cad("Roamer", "Jungler"))).toBe(
      "Roamer",
    );
  });

  it("falls back to cadangan secondary_role when main is empty", () => {
    expect(derivePromotionRole("Goldlaner", cad("", "Jungler"))).toBe(
      "Jungler",
    );
  });

  it("falls back to Flex when nothing else is available", () => {
    expect(derivePromotionRole("Goldlaner", cad("", null))).toBe("Flex");
  });

  it("missingRole empty → falls back to cadangan's preferred role", () => {
    expect(derivePromotionRole("", cad("Midlaner"))).toBe("Midlaner");
  });

  it("returns 'Flex' for the worst-case input", () => {
    expect(derivePromotionRole("", cad("", null))).toBe("Flex");
  });
});
