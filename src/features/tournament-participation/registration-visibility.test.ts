import { describe, expect, it } from "vitest";
import { canShowTournamentCard } from "./registration-visibility";

describe("V2 tournament registration visibility", () => {
  it("keeps the V2 member card available for the waitlist after room quota is full", () => {
    expect(canShowTournamentCard(false, "solo_v2")).toBe(true);
  });

  it("keeps the V2 member card visible after registration closes", () => {
    expect(canShowTournamentCard(false, "solo_v2")).toBe(true);
  });

  it("preserves the legacy room open and quota-full behavior", () => {
    expect(canShowTournamentCard(true)).toBe(true);
    expect(canShowTournamentCard(false)).toBe(false);
  });
});
