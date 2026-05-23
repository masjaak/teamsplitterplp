import { describe, expect, it } from "vitest";
import {
  buildTeamLineupShareText,
  type TeamLineupShareOpts,
} from "./share-team-lineup";
import type { Player } from "./players";

// State-machine for the lineup-share text:
//
//   Inputs:
//     roomTitle    — header eyebrow line
//     teamName     — full name (e.g. "Ronda Midlane")
//     teamCode     — short code (e.g. "RM")
//     players      — 1..5 active players in the team
//     opponentCode — opponent code or null when bracket not generated
//     roomUrl      — full URL to the public room
//
//   Output:
//     One WhatsApp-friendly text block. Always emits exactly the 5
//     canonical role rows (Roamer/Jungler/Midlaner/Goldlaner/Explaner)
//     in that fixed order, '-' for empty slots.
//
//   Role assignment per player (priority ladder):
//     1. assigned_role  (set by Split Team)
//     2. main_role      (form input)
//     3. secondary_role (form input)
//     4. "Flex"         (defensive bucket — shows up only if a player
//                        had every role field empty, which would mean
//                        bad input. Lineup will then have a "-" in
//                        whichever canonical slot they didn't fill.)
//
//   Display name per player:
//     1. nickname       (in-game handle — primary)
//     2. name           (registration name fallback)
//     3. "-"            (defensive)

let _id = 0;
type PlayerOverride = {
  id?: string;
  name?: string;
  nickname?: string;
  // Widened to string so tests can verify the empty-string fallback
  // path even though Player.main_role is a stricter Role union.
  main_role?: string;
  secondary_role?: string | null;
  rank?: string;
  status?: string;
  is_valid?: boolean;
  created_at?: string;
  updated_at?: string;
  team_name?: string;
  assigned_role?: string;
};
function p(opts: PlayerOverride = {}): Player {
  _id += 1;
  return {
    id: opts.id ?? `p${_id}`,
    name: opts.name ?? `Name${_id}`,
    nickname: opts.nickname ?? `nick${_id}`,
    main_role: (opts.main_role ?? "Midlaner") as Player["main_role"],
    secondary_role: (opts.secondary_role ??
      null) as Player["secondary_role"],
    rank: (opts.rank ?? "Mythic") as Player["rank"],
    status: (opts.status ?? "Ready") as Player["status"],
    is_valid: opts.is_valid ?? true,
    created_at: opts.created_at ?? new Date().toISOString(),
    updated_at: opts.updated_at ?? new Date().toISOString(),
    team_name: opts.team_name ?? "Ronda Midlane",
    assigned_role: opts.assigned_role ?? "",
  };
}

const baseOpts = (
  players: Player[],
  override: Partial<TeamLineupShareOpts> = {},
): TeamLineupShareOpts => ({
  roomTitle: "Mabar Sabtu Malam",
  teamName: "Ronda Midlane",
  teamCode: "RM",
  players,
  opponentCode: "SL",
  roomUrl: "https://tsplp.app/room/MABAR-001",
  ...override,
});

describe("buildTeamLineupShareText", () => {
  it("renders the full template with all 5 canonical roles in order", () => {
    const players = [
      p({ nickname: "Bagong", assigned_role: "Roamer" }),
      p({ nickname: "EL JUMAWA", assigned_role: "Jungler" }),
      p({ nickname: "DaddyMissWar", assigned_role: "Midlaner" }),
      p({ nickname: "HxL", assigned_role: "Goldlaner" }),
      p({ nickname: "Arno", assigned_role: "Explaner" }),
    ];
    const text = buildTeamLineupShareText(baseOpts(players));

    expect(text).toContain("🔥 LINEUP Ronda Midlane");
    expect(text).toContain("RM · Mabar Sabtu Malam");
    expect(text).toContain("Roamer: Bagong");
    expect(text).toContain("Jungler: EL JUMAWA");
    expect(text).toContain("Midlaner: DaddyMissWar");
    expect(text).toContain("Goldlaner: HxL");
    expect(text).toContain("Explaner: Arno");
    expect(text).toContain("RM vs SL");
    expect(text).toContain("Cek room:");
    expect(text).toContain("https://tsplp.app/room/MABAR-001");
  });

  it("ALWAYS emits the 5 canonical role rows in fixed order", () => {
    // Even with shuffled input order, output stays Roamer → Explaner.
    const players = [
      p({ nickname: "Explaner1", assigned_role: "Explaner" }),
      p({ nickname: "Roamer1", assigned_role: "Roamer" }),
      p({ nickname: "Midlaner1", assigned_role: "Midlaner" }),
      p({ nickname: "Goldlaner1", assigned_role: "Goldlaner" }),
      p({ nickname: "Jungler1", assigned_role: "Jungler" }),
    ];
    const text = buildTeamLineupShareText(baseOpts(players));
    const idx = (label: string) => text.indexOf(label);
    expect(idx("Roamer:")).toBeLessThan(idx("Jungler:"));
    expect(idx("Jungler:")).toBeLessThan(idx("Midlaner:"));
    expect(idx("Midlaner:")).toBeLessThan(idx("Goldlaner:"));
    expect(idx("Goldlaner:")).toBeLessThan(idx("Explaner:"));
  });

  it("missing role in team → '-' placeholder", () => {
    // Only 3 players, missing Roamer + Goldlaner.
    const players = [
      p({ nickname: "Jung", assigned_role: "Jungler" }),
      p({ nickname: "Mid", assigned_role: "Midlaner" }),
      p({ nickname: "Exp", assigned_role: "Explaner" }),
    ];
    const text = buildTeamLineupShareText(baseOpts(players));
    expect(text).toContain("Roamer: -");
    expect(text).toContain("Jungler: Jung");
    expect(text).toContain("Midlaner: Mid");
    expect(text).toContain("Goldlaner: -");
    expect(text).toContain("Explaner: Exp");
  });

  it("uses assigned_role first; falls back to main_role then secondary_role", () => {
    const players = [
      // assigned_role wins
      p({
        nickname: "A",
        main_role: "Roamer",
        secondary_role: null,
        assigned_role: "Midlaner",
      }),
      // empty assigned_role → main_role
      p({
        nickname: "B",
        main_role: "Goldlaner",
        secondary_role: "Roamer",
        assigned_role: "",
      }),
      // empty assigned + main → secondary_role
      p({
        nickname: "C",
        main_role: "",
        secondary_role: "Jungler",
        assigned_role: "",
      }),
    ];
    const text = buildTeamLineupShareText(baseOpts(players));
    expect(text).toContain("Midlaner: A");
    expect(text).toContain("Goldlaner: B");
    expect(text).toContain("Jungler: C");
  });

  it("nickname missing → falls back to registration name", () => {
    const players = [
      p({
        name: "Reza",
        nickname: "",
        assigned_role: "Midlaner",
      }),
    ];
    const text = buildTeamLineupShareText(baseOpts(players));
    expect(text).toContain("Midlaner: Reza");
  });

  it("nickname AND name missing → '-' for that slot", () => {
    const players = [
      p({ name: "", nickname: "", assigned_role: "Midlaner" }),
    ];
    const text = buildTeamLineupShareText(baseOpts(players));
    expect(text).toContain("Midlaner: -");
  });

  it("two players in the same role → comma-separated", () => {
    // Forced overlap (rare but possible if old data has duplicate
    // assignments). Show both, comma-separated, sorted by created_at
    // so output is deterministic.
    const players = [
      p({
        nickname: "Mid1",
        assigned_role: "Midlaner",
        created_at: "2026-01-01T00:00:00Z",
      }),
      p({
        nickname: "Mid2",
        assigned_role: "Midlaner",
        created_at: "2026-01-02T00:00:00Z",
      }),
    ];
    const text = buildTeamLineupShareText(baseOpts(players));
    expect(text).toContain("Midlaner: Mid1, Mid2");
  });

  it("opponent missing → 'Menunggu jadwal match dari admin'", () => {
    const text = buildTeamLineupShareText(
      baseOpts([p({ assigned_role: "Roamer" })], { opponentCode: null }),
    );
    expect(text).toContain("Menunggu jadwal match dari admin");
    expect(text).not.toMatch(/vs\s*$/m);
    expect(text).not.toContain("vs null");
  });

  it("does not emit triple newlines", () => {
    const text = buildTeamLineupShareText(baseOpts([]));
    expect(text).not.toContain("\n\n\n");
  });

  it("output ends without trailing whitespace", () => {
    const text = buildTeamLineupShareText(
      baseOpts([p({ assigned_role: "Roamer" })]),
    );
    expect(text).toBe(text.trimEnd());
  });

  it("is deterministic — same input → same output", () => {
    const players = [p({ assigned_role: "Roamer" })];
    expect(buildTeamLineupShareText(baseOpts(players))).toBe(
      buildTeamLineupShareText(baseOpts(players)),
    );
  });

  it("empty players array still renders 5 placeholder rows (defensive)", () => {
    const text = buildTeamLineupShareText(baseOpts([]));
    expect(text).toContain("Roamer: -");
    expect(text).toContain("Jungler: -");
    expect(text).toContain("Midlaner: -");
    expect(text).toContain("Goldlaner: -");
    expect(text).toContain("Explaner: -");
  });
});
