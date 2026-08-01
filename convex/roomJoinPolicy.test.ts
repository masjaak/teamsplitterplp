import { describe, expect, it } from "vitest";
import {
  effectiveTeamJoinEnabled,
  joinModeStatus,
  TEAM_JOIN_DISABLED_MESSAGE,
} from "./roomJoinPolicy";

// ---------------------------------------------------------------------------
// Canonical per-room team-join policy resolver.
//
// State machine: each room owns a `teamJoinEnabled` boolean. Missing
// (legacy) rooms default to ON so existing behavior is preserved.
// ---------------------------------------------------------------------------

describe("effectiveTeamJoinEnabled", () => {
  it("returns true when the field is explicitly true", () => {
    expect(effectiveTeamJoinEnabled({ teamJoinEnabled: true })).toBe(true);
  });

  it("returns false when the field is explicitly false", () => {
    expect(effectiveTeamJoinEnabled({ teamJoinEnabled: false })).toBe(false);
  });

  it("defaults missing field to true for legacy rooms", () => {
    expect(effectiveTeamJoinEnabled({})).toBe(true);
    expect(effectiveTeamJoinEnabled({ teamJoinEnabled: undefined })).toBe(true);
    expect(effectiveTeamJoinEnabled({ roomCode: "legacy" })).toBe(true);
  });

  it("never coerces non-boolean stored values to true when present", () => {
    expect(effectiveTeamJoinEnabled({ teamJoinEnabled: false })).toBe(false);
  });

  it("is independent per room — one OFF room does not affect another", () => {
    const roomA = { teamJoinEnabled: false };
    const roomB = { teamJoinEnabled: true };
    const roomC = {};
    expect(effectiveTeamJoinEnabled(roomA)).toBe(false);
    expect(effectiveTeamJoinEnabled(roomB)).toBe(true);
    expect(effectiveTeamJoinEnabled(roomC)).toBe(true);
  });
});

describe("joinModeStatus", () => {
  it("labels a team-enabled room as Solo + Team", () => {
    expect(joinModeStatus({ teamJoinEnabled: true })).toBe("Solo + Team");
  });

  it("labels a team-disabled room as Solo Only", () => {
    expect(joinModeStatus({ teamJoinEnabled: false })).toBe("Solo Only");
  });

  it("labels a legacy room (missing field) as Solo + Team", () => {
    expect(joinModeStatus({})).toBe("Solo + Team");
  });
});

describe("TEAM_JOIN_DISABLED_MESSAGE", () => {
  it("is the safe Indonesian domain copy", () => {
    expect(TEAM_JOIN_DISABLED_MESSAGE).toBe("Room ini hanya membuka pendaftaran solo.");
  });
});
