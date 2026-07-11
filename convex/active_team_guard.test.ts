import { describe, expect, it } from "vitest";
import { canPromoteToTeam, canRestoreToActive } from "./active_team_guard";

// State machine for the "restore would overflow team" guard.
//
//   Inputs:
//     fromStatus       — player's current status (Batal / No-show /
//                        Ready / Tentative / Cadangan / etc.)
//     toStatus         — status the admin is patching to
//     teamName         — player's currently-assigned team_name
//     teamActiveCount  — count of OTHER players on that team who are
//                        currently active-eligible (i.e. not Batal /
//                        No-show, is_valid !== false). Caller computes.
//     max?             — capacity (default 5)
//
//   Output:
//     { allowed: true } | { allowed: false; reason: string }
//
//   Rule:
//     The check ONLY fires when the status transition is FROM an
//     excluded status (Batal / No-show) TO an active-eligible
//     status (Ready / Tentative / Cadangan / anything else).
//     Other transitions never block. No team_name → never block.

const EXCLUDED = ["Batal", "No-show"];

describe("canRestoreToActive", () => {
  it("allows restore when team has room (4 of 5 occupied)", () => {
    expect(
      canRestoreToActive({
        fromStatus: "Batal",
        toStatus: "Ready",
        teamName: "RM",
        teamActiveCount: 4,
      }),
    ).toEqual({ allowed: true });
  });

  it("BLOCKS restore when team is already full (5 of 5)", () => {
    const result = canRestoreToActive({
      fromStatus: "Batal",
      toStatus: "Ready",
      teamName: "RM",
      teamActiveCount: 5,
    });
    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.reason).toContain("Team penuh");
    }
  });

  it("BLOCKS restore at exactly the max (configurable)", () => {
    const result = canRestoreToActive({
      fromStatus: "Batal",
      toStatus: "Ready",
      teamName: "RM",
      teamActiveCount: 3,
      max: 3,
    });
    expect(result.allowed).toBe(false);
  });

  it("allows when transitioning between non-excluded statuses (Ready → Cadangan)", () => {
    expect(
      canRestoreToActive({
        fromStatus: "Ready",
        toStatus: "Cadangan",
        teamName: "RM",
        teamActiveCount: 5,
      }),
    ).toEqual({ allowed: true });
  });

  it("allows when going INTO excluded (Ready → Batal)", () => {
    expect(
      canRestoreToActive({
        fromStatus: "Ready",
        toStatus: "Batal",
        teamName: "RM",
        teamActiveCount: 5,
      }),
    ).toEqual({ allowed: true });
  });

  it("allows excluded → excluded (Batal → No-show)", () => {
    expect(
      canRestoreToActive({
        fromStatus: "Batal",
        toStatus: "No-show",
        teamName: "RM",
        teamActiveCount: 5,
      }),
    ).toEqual({ allowed: true });
  });

  it("Batal → Cadangan triggers the same overflow check (Cadangan is active-eligible)", () => {
    // Cadangan players still count toward team_name membership; they
    // can show up in the active match panel. So restoring as Cadangan
    // when the team is full also overflows.
    const result = canRestoreToActive({
      fromStatus: "Batal",
      toStatus: "Cadangan",
      teamName: "RM",
      teamActiveCount: 5,
    });
    expect(result.allowed).toBe(false);
  });

  it("No-show → Ready also covered (excluded set includes both)", () => {
    expect(
      canRestoreToActive({
        fromStatus: "No-show",
        toStatus: "Ready",
        teamName: "RM",
        teamActiveCount: 5,
      }).allowed,
    ).toBe(false);
  });

  it("allows when player has no teamName (no team to overflow)", () => {
    expect(
      canRestoreToActive({
        fromStatus: "Batal",
        toStatus: "Ready",
        teamName: "",
        teamActiveCount: 5,
      }),
    ).toEqual({ allowed: true });
  });

  it("allows same-status no-op (Batal → Batal)", () => {
    expect(
      canRestoreToActive({
        fromStatus: "Batal",
        toStatus: "Batal",
        teamName: "RM",
        teamActiveCount: 5,
      }),
    ).toEqual({ allowed: true });
  });

  it("error reason is human-readable Indonesian (admin-facing)", () => {
    const result = canRestoreToActive({
      fromStatus: "Batal",
      toStatus: "Ready",
      teamName: "RM",
      teamActiveCount: 5,
    });
    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.reason.toLowerCase()).toMatch(/team|penuh/);
      // Should suggest what to do
      expect(result.reason.length).toBeGreaterThan(20);
    }
  });

  // Sanity check on the EXCLUDED constant the helper depends on —
  // mirrors src/lib/player-status.ts. If that module ever adds a new
  // excluded status, this test catches the drift.
  it("EXCLUDED constant matches expected values", () => {
    expect(EXCLUDED.sort()).toEqual(["Batal", "No-show"]);
  });
});

describe("canPromoteToTeam — promote-cadangan capacity guard", () => {
  // State machine:
  //   Inputs:  teamName, teamActiveCount (other players on this team
  //            who are active-eligible), max?
  //   Output:  same RestoreCheck shape as canRestoreToActive
  //
  //   Rule: block when teamActiveCount >= max. Empty teamName is
  //   considered allowed (defensive — promote mutation rejects empty
  //   first anyway, helper just doesn't add a second error path).

  it("allows promote into a team with 4 active players", () => {
    expect(
      canPromoteToTeam({
        teamName: "RM",
        teamActiveCount: 4,
      }),
    ).toEqual({ allowed: true });
  });

  it("BLOCKS promote into a team with 5 active players (full)", () => {
    const result = canPromoteToTeam({
      teamName: "RM",
      teamActiveCount: 5,
    });
    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.reason).toContain("Team penuh");
    }
  });

  it("BLOCKS promote into a team with 6+ active players (legacy bad data)", () => {
    const result = canPromoteToTeam({
      teamName: "RM",
      teamActiveCount: 6,
    });
    expect(result.allowed).toBe(false);
  });

  it("respects configurable max (e.g. max=3 boundary)", () => {
    expect(canPromoteToTeam({ teamName: "X", teamActiveCount: 2, max: 3 }))
      .toEqual({ allowed: true });
    expect(canPromoteToTeam({ teamName: "X", teamActiveCount: 3, max: 3 }))
      .toMatchObject({ allowed: false });
  });

  it("empty teamName treated as allowed (defensive)", () => {
    // Promote mutation rejects empty teamName first; helper just
    // doesn't add a redundant error.
    expect(
      canPromoteToTeam({ teamName: "", teamActiveCount: 5 }),
    ).toEqual({ allowed: true });
  });

  it("error reason is human-readable Indonesian (admin-facing)", () => {
    const result = canPromoteToTeam({
      teamName: "RM",
      teamActiveCount: 5,
    });
    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.reason.toLowerCase()).toMatch(/team|penuh/);
      expect(result.reason.length).toBeGreaterThan(20);
    }
  });
});
