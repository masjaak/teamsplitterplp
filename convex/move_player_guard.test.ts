import { describe, expect, it } from "vitest";
import { canMovePlayer } from "./move_player_guard";

// Pure validator for the admin Pindah Team flow. Same shape as
// canSubstitutePlayer / canRestoreToActive / canPromoteToTeam in
// the active_team_guard family. Used both client + server side.
//
// Rules:
//   1. player.isValid
//   2. player.status not Batal/No-show (admin uses Restore for that)
//   3. target team name non-empty
//   4. target team !== player's current team (no-op rejection)
//   5. target team active count < max (default 5)
//   6. target team has no Finished match (preserve recorded results)
//
// Pure — no DB. Convex mutation passes counts + finished flag
// computed via queries.

const ACTIVE = "Ready";
const TENT = "Tentative";
const CAD = "Cadangan";
const BATAL = "Batal";
const NOSHOW = "No-show";

function p(
  over: Partial<{
    isValid: boolean;
    teamName?: string;
    status: string;
  }> = {},
) {
  return {
    isValid: true,
    teamName: undefined,
    status: ACTIVE,
    ...over,
  };
}

describe("canMovePlayer", () => {
  it("happy path — moves Cadangan into a team with room", () => {
    const r = canMovePlayer({
      player: p({ status: CAD, teamName: undefined }),
      targetTeamName: "RM",
      targetTeamActiveCount: 4,
      targetTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(true);
  });

  it("happy path — moves Ready player from team A to team B with room", () => {
    const r = canMovePlayer({
      player: p({ status: ACTIVE, teamName: "PSG" }),
      targetTeamName: "RM",
      targetTeamActiveCount: 4,
      targetTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(true);
  });

  it("rejects invalid player", () => {
    const r = canMovePlayer({
      player: p({ isValid: false, status: ACTIVE }),
      targetTeamName: "RM",
      targetTeamActiveCount: 0,
      targetTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(false);
  });

  it("rejects Batal/No-show player (use Restore instead)", () => {
    for (const s of [BATAL, NOSHOW]) {
      const r = canMovePlayer({
        player: p({ status: s }),
        targetTeamName: "RM",
        targetTeamActiveCount: 0,
        targetTeamHasFinishedMatch: false,
      });
      expect(r.allowed).toBe(false);
    }
  });

  it("rejects empty target team name", () => {
    const r = canMovePlayer({
      player: p({ status: TENT }),
      targetTeamName: "",
      targetTeamActiveCount: 0,
      targetTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(false);
  });

  it("rejects target team that's already full (>=5 active)", () => {
    const r = canMovePlayer({
      player: p({ status: CAD }),
      targetTeamName: "RM",
      targetTeamActiveCount: 5,
      targetTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason).toContain("penuh");
  });

  it("rejects move when target team has a Finished match", () => {
    const r = canMovePlayer({
      player: p({ status: CAD }),
      targetTeamName: "RM",
      targetTeamActiveCount: 4,
      targetTeamHasFinishedMatch: true,
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason.toLowerCase()).toContain("selesai");
  });

  it("rejects no-op move (player already on target team)", () => {
    const r = canMovePlayer({
      player: p({ status: ACTIVE, teamName: "RM" }),
      targetTeamName: "RM",
      targetTeamActiveCount: 4,
      targetTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(false);
  });

  it("respects custom max (e.g. 3 for a 3v3 mode)", () => {
    const r = canMovePlayer({
      player: p({ status: CAD }),
      targetTeamName: "RM",
      targetTeamActiveCount: 3,
      targetTeamHasFinishedMatch: false,
      max: 3,
    });
    expect(r.allowed).toBe(false);
  });
});
