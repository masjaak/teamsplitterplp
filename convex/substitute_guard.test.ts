import { describe, expect, it } from "vitest";
import { canSubstitutePlayer } from "./substitute_guard";

// Pure validator for the admin Ganti Pemain (substitute) flow.
// Returns { allowed: true } or { allowed: false, reason: <Indonesian> }.
//
// The Convex mutation calls this with player rows + a precomputed
// `outgoingTeamHasFinishedMatch` boolean (computed by querying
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
      outgoingTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(true);
  });

  it("happy path — incoming Tentative without team is also eligible", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE }),
      incoming: p({ teamName: undefined, status: TENTATIVE }),
      outgoingStatus: NOSHOW,
      outgoingTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(true);
  });

  it("rejects outgoing without team_name (player isn't really 'active' on a team)", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: undefined, status: ACTIVE }),
      incoming: p({ status: CADANGAN }),
      outgoingStatus: BATAL,
      outgoingTeamHasFinishedMatch: false,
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
        outgoingTeamHasFinishedMatch: false,
      });
      expect(r.allowed).toBe(false);
    }
  });

  it("rejects outgoing with isValid=false (soft-deleted)", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE, isValid: false }),
      incoming: p({ status: CADANGAN }),
      outgoingStatus: BATAL,
      outgoingTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(false);
  });

  it("rejects incoming already in an active team", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE }),
      incoming: p({ teamName: "PSG", status: ACTIVE }),
      outgoingStatus: BATAL,
      outgoingTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason).toContain("team");
  });

  it("rejects incoming with excluded status (Batal/No-show)", () => {
    for (const s of [BATAL, NOSHOW]) {
      const r = canSubstitutePlayer({
        outgoing: p({ teamName: "RM", status: ACTIVE }),
        incoming: p({ status: s }),
        outgoingStatus: BATAL,
        outgoingTeamHasFinishedMatch: false,
      });
      expect(r.allowed).toBe(false);
    }
  });

  it("rejects incoming with isValid=false", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE }),
      incoming: p({ status: CADANGAN, isValid: false }),
      outgoingStatus: BATAL,
      outgoingTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(false);
  });

  it("rejects different rooms", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE, roomId: "room-1" }),
      incoming: p({ status: CADANGAN, roomId: "room-2" }),
      outgoingStatus: BATAL,
      outgoingTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason).toContain("room");
  });

  it("rejects when outgoing's team has a Finished match (preserve match result)", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE }),
      incoming: p({ status: CADANGAN }),
      outgoingStatus: BATAL,
      outgoingTeamHasFinishedMatch: true,
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason.toLowerCase()).toContain("selesai");
  });

  it("rejects invalid outgoingStatus (must be Batal or No-show only)", () => {
    const r = canSubstitutePlayer({
      outgoing: p({ teamName: "RM", status: ACTIVE }),
      incoming: p({ status: CADANGAN }),
      outgoingStatus: "Cadangan" as never,
      outgoingTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(false);
  });

  it("rejects when outgoing and incoming are the same player", () => {
    const same = p({ teamName: "RM", status: ACTIVE });
    const r = canSubstitutePlayer({
      outgoing: same,
      incoming: same,
      outgoingStatus: BATAL,
      outgoingTeamHasFinishedMatch: false,
    });
    expect(r.allowed).toBe(false);
  });
});
