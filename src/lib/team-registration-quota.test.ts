import { describe, it, expect } from "vitest";
import {
  getTeamRegistrationQuota,
  canRegisterAnotherTeam,
  TEAM_REGISTRATION_MAX,
} from "./team-registration-quota";

// ---------------------------------------------------------------------------
// State machine: team registration quota
// ---------------------------------------------------------------------------
//
// A room can accept at most TEAM_REGISTRATION_MAX squads via the public
// "Daftarkan Tim" form. Once that cap is hit the form locks itself out
// AND the server-side `submitTeamToRoom` mutation rejects further team
// submissions. Solo registration is unaffected (separate flow).
//
// Pure helpers — no Convex, no React, no randomness.
//
// State transitions for `getTeamRegistrationQuota(used)`:
//   used = 0          → { used: 0, max: 4, remaining: 4, full: false }
//   used in [1..max-1]→ { used, max, remaining: max-used, full: false }
//   used >= max       → { used, max, remaining: 0, full: true }
//   used < 0 / NaN    → defaults to 0 (defensive — never trust input)
//
// `canRegisterAnotherTeam(used)` is the boolean shorthand: equivalent
// to `!getTeamRegistrationQuota(used).full`.

describe("TEAM_REGISTRATION_MAX", () => {
  it("is 4 (hard cap for the public team-registration form)", () => {
    expect(TEAM_REGISTRATION_MAX).toBe(4);
  });
});

describe("getTeamRegistrationQuota", () => {
  it("returns 0/4 with 4 remaining and not full when no teams have registered", () => {
    expect(getTeamRegistrationQuota(0)).toEqual({
      used: 0,
      max: 4,
      remaining: 4,
      full: false,
    });
  });

  it("counts down remaining as teams register", () => {
    expect(getTeamRegistrationQuota(1)).toMatchObject({ used: 1, remaining: 3, full: false });
    expect(getTeamRegistrationQuota(2)).toMatchObject({ used: 2, remaining: 2, full: false });
    expect(getTeamRegistrationQuota(3)).toMatchObject({ used: 3, remaining: 1, full: false });
  });

  it("flips to full when used hits the cap", () => {
    expect(getTeamRegistrationQuota(4)).toEqual({
      used: 4,
      max: 4,
      remaining: 0,
      full: true,
    });
  });

  it("clamps remaining to 0 if used exceeds the cap (defensive)", () => {
    expect(getTeamRegistrationQuota(5)).toEqual({
      used: 5,
      max: 4,
      remaining: 0,
      full: true,
    });
    expect(getTeamRegistrationQuota(99)).toMatchObject({ remaining: 0, full: true });
  });

  it("treats negative / NaN / non-finite as 0 (defensive)", () => {
    expect(getTeamRegistrationQuota(-1)).toMatchObject({ used: 0, remaining: 4, full: false });
    expect(getTeamRegistrationQuota(NaN)).toMatchObject({ used: 0, remaining: 4, full: false });
    expect(getTeamRegistrationQuota(Number.POSITIVE_INFINITY)).toMatchObject({
      used: 0,
      remaining: 4,
      full: false,
    });
  });

  it("floors fractional input", () => {
    expect(getTeamRegistrationQuota(2.7)).toMatchObject({ used: 2, remaining: 2 });
  });
});

describe("canRegisterAnotherTeam", () => {
  it("is true when below cap", () => {
    expect(canRegisterAnotherTeam(0)).toBe(true);
    expect(canRegisterAnotherTeam(3)).toBe(true);
  });

  it("is false at and above cap", () => {
    expect(canRegisterAnotherTeam(4)).toBe(false);
    expect(canRegisterAnotherTeam(5)).toBe(false);
  });

  it("is true for negative / NaN (treated as 0)", () => {
    expect(canRegisterAnotherTeam(-1)).toBe(true);
    expect(canRegisterAnotherTeam(NaN)).toBe(true);
  });
});
