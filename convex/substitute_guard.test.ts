import { describe, expect, it } from "vitest";
import { canSubstitutePlayer } from "./substitute_guard";

// Pure validator for the admin Ganti Pemain (substitute) flow.
// Returns { allowed: true } or { allowed: false, reason: <Indonesian> }.
//
// The Convex mutation calls this with player rows + a precomputed
// `outgoingTeamHasUpcomingMatch` boolean (computed by querying
// bracketMatches). Same shape as canRestoreToActive /
// canPromoteToTeam in active_team_guard.ts so the admin UI can
// surface the same error messages either side.
//
// Rules:
//   ok    : outgoing is active in a team, incoming is a valid
//           reserve (no team_name), same room, valid status,
//           outgoing's team has no Finished match.
//   error : any of the above missing.

type Player = {
  isValid: boolean;
  teamName?: string;
  status: string;
  roomId?: string;
};

const ACTIVE = "Ready";
const CADANGAN = "Cadangan";
const TENTATIVE = "Tentative";
const BATAL = "Batal";
const NOSHOW = "No-show";

function p(over: Partial<Player> = {}): Player {
  return {
    isValid: true,
    teamName: undefined,
    status: ACTIVE,
    roomId: "room-1",
    ...over,
  };
}

describe("canSubstitutePlayer", () => {
  it("happy path — Cadangan replaces active player, outgoing → Batal", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE }),
      incoming: p({ teamName: undefined, status: CADANGAN }),
      outgoingStatus: BATAL,
      outgoingTeamHasUpcomingMatch: true,
    });
    expect(r.allowed).toBe(true);
  });

  it("happy path — incoming Tentative without team is also eligible", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE }),
      incoming: p({ teamName: undefined, status: TENTATIVE }),
      outgoingStatus: NOSHOW,
      outgoingTeamHasUpcomingMatch: true,
    });
    expect(r.allowed).toBe(true);
  });

  it("rejects outgoing without team_name (player isn't really 'active' on a team)", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: undefined, status: ACTIVE }),
      incoming: p({ status: CADANGAN }),
      outgoingStatus: BATAL,
      outgoingTeamHasUpcomingMatch: true,
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason).toContain("team");
  });

  it("rejects outgoing already excluded (Batal/No-show — not active)", () => {
    for (const s of [BATAL, NOSHOW]) {
      const r = canSubstitutePlayer({
        outgoing: p({ teamName: "RM", status: s }),
        incoming: p({ status: CADANGAN }),
        outgoingStatus: BATAL,
        outgoingTeamHasUpcomingMatch: true,
      });
      expect(r.allowed).toBe(false);
    }
  });

  it("rejects outgoing with isValid=false (soft-deleted)", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE, isValid: false }),
      incoming: p({ status: CADANGAN }),
      outgoingStatus: BATAL,
      outgoingTeamHasUpcomingMatch: true,
    });
    expect(r.allowed).toBe(false);
  });

  it("rejects incoming whose team is still active (has upcoming matches)", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE }),
      incoming: p({ teamName: "PSG", status: ACTIVE }),
      outgoingStatus: BATAL,
      outgoingTeamHasUpcomingMatch: true,
      incomingTeamEliminated: false,
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason).toContain("team");
  });

  it("ALLOWS incoming whose team is eliminated (lost / no upcoming matches)", () => {
    // A player from a team that already lost should be reusable as
    // a substitute for a still-active team. This is the live-mabar
    // workflow.
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE }),
      incoming: p({ teamName: "Satpam Lord", status: ACTIVE }),
      outgoingStatus: BATAL,
      outgoingTeamHasUpcomingMatch: true,
      incomingTeamEliminated: true,
    });
    expect(r.allowed).toBe(true);
  });

  it("ALLOWS Ready/Tentative incoming with empty team_name (true reserve)", () => {
    for (const s of [ACTIVE, TENTATIVE, CADANGAN]) {
      const r = canSubstitutePlayer({
        outgoing: p({ teamName: "RM", status: ACTIVE }),
        incoming: p({ teamName: undefined, status: s }),
        outgoingStatus: BATAL,
        outgoingTeamHasUpcomingMatch: true,
      });
      expect(r.allowed).toBe(true);
    }
  });

  it("rejects incoming with excluded status (Batal/No-show)", () => {
    for (const s of [BATAL, NOSHOW]) {
      const r = canSubstitutePlayer({
        outgoing: p({ teamName: "RM", status: ACTIVE }),
        incoming: p({ status: s }),
        outgoingStatus: BATAL,
        outgoingTeamHasUpcomingMatch: true,
      });
      expect(r.allowed).toBe(false);
    }
  });

  it("rejects incoming with isValid=false", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE }),
      incoming: p({ status: CADANGAN, isValid: false }),
      outgoingStatus: BATAL,
      outgoingTeamHasUpcomingMatch: true,
    });
    expect(r.allowed).toBe(false);
  });

  it("rejects different rooms", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE, roomId: "room-1" }),
      incoming: p({ status: CADANGAN, roomId: "room-2" }),
      outgoingStatus: BATAL,
      outgoingTeamHasUpcomingMatch: true,
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason).toContain("room");
  });

  it("rejects when outgoing's team has NO upcoming match left (eliminated/done)", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE }),
      incoming: p({ status: CADANGAN }),
      outgoingStatus: BATAL,
      outgoingTeamHasUpcomingMatch: false,
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) {
      expect(r.reason.toLowerCase()).toContain("berikutnya");
    }
  });

  it("ALLOWS substitution when team advanced (has Finished match AND Upcoming match)", () => {
    // BUG REGRESSION: Ronda Midlane won R1 (Finished) and is now
    // in Match 9 Final (Upcoming). Substitution must be allowed.
    // Previously the validator blocked any team with ANY Finished
    // match — wrong: only blocks if team has nothing upcoming.
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "Ronda Midlane", status: ACTIVE }),
      incoming: p({ status: CADANGAN }),
      outgoingStatus: BATAL,
      outgoingTeamHasUpcomingMatch: true,
    });
    expect(r.allowed).toBe(true);
  });

  it("ALLOWS substitution for a team only in Upcoming Final", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "Final Team", status: ACTIVE }),
      incoming: p({ status: CADANGAN }),
      outgoingStatus: BATAL,
      outgoingTeamHasUpcomingMatch: true,
    });
    expect(r.allowed).toBe(true);
  });

  it("rejects invalid outgoingStatus (must be Batal or No-show only)", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE }),
      incoming: p({ status: CADANGAN }),
      outgoingStatus: "Cadangan" as never,
      outgoingTeamHasUpcomingMatch: true,
    });
    expect(r.allowed).toBe(false);
  });

  it("rejects when outgoing and incoming are the same player", () => {
    const same = p({ teamName: "RM", status: ACTIVE });
    const r = canSubstitutePlayer({
      outgoing: same,
      incoming: same,
      outgoingStatus: BATAL,
      outgoingTeamHasUpcomingMatch: true,
    });
    expect(r.allowed).toBe(false);
  });
});
