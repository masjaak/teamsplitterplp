import { describe, expect, it } from "vitest";
import { effectiveTeamJoinEnabled, joinModeStatusLabel } from "./rooms";

describe("effectiveTeamJoinEnabled", () => {
  it("prefers the server-resolved effective value when present", () => {
    expect(effectiveTeamJoinEnabled({ teamJoinEnabledEffective: false })).toBe(false);
    expect(effectiveTeamJoinEnabled({ teamJoinEnabledEffective: true })).toBe(true);
  });

  it("falls back to the stored value when no effective value is present", () => {
    expect(effectiveTeamJoinEnabled({ teamJoinEnabled: false })).toBe(false);
    expect(effectiveTeamJoinEnabled({ teamJoinEnabled: true })).toBe(true);
  });

  it("defaults legacy rooms (no field at all) to ON", () => {
    expect(effectiveTeamJoinEnabled({})).toBe(true);
  });
});

describe("joinModeStatusLabel", () => {
  it("labels team-enabled rooms Solo + Team", () => {
    expect(joinModeStatusLabel({ teamJoinEnabledEffective: true })).toBe("Solo + Team");
    expect(joinModeStatusLabel({})).toBe("Solo + Team");
  });

  it("labels team-disabled rooms Solo Only", () => {
    expect(joinModeStatusLabel({ teamJoinEnabledEffective: false })).toBe("Solo Only");
    expect(joinModeStatusLabel({ teamJoinEnabled: false })).toBe("Solo Only");
  });
});
