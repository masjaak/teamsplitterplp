import { describe, expect, it } from "vitest";
import { resolveOwnedRegistrationTransition } from "./room_registration";

const EXISTING = {
  active_solo: { isValid: true, participationMode: "solo" },
  active_party: { isValid: true, participationMode: "party" },
  cancelled_solo: { isValid: false, participationMode: "solo" },
  cancelled_party: { isValid: false, participationMode: "party" },
} as const;

describe("owned Room registration state transitions", () => {
  for (const [state, existing, targetMode, action, capacityDelta] of [
    ["missing", null, "solo", "created", 1],
    ["missing", null, "party", "created", 1],
    ["cancelled_solo", EXISTING.cancelled_solo, "solo", "reactivated", 1],
    ["cancelled_solo", EXISTING.cancelled_solo, "party", "reactivated", 1],
    ["cancelled_party", EXISTING.cancelled_party, "solo", "reactivated", 1],
    ["cancelled_party", EXISTING.cancelled_party, "party", "reactivated", 1],
    ["active_solo", EXISTING.active_solo, "party", "updated", 0],
    ["active_party", EXISTING.active_party, "solo", "updated", 0],
    ["active_party", EXISTING.active_party, "party", "updated", 0],
    ["active_solo", EXISTING.active_solo, "solo", "updated", 0],
  ] as const) {
    it(`${state} -> ${targetMode}`, () => {
      expect(resolveOwnedRegistrationTransition(existing, targetMode)).toEqual({
        allowed: true,
        previousState: state,
        resultingState: targetMode === "party" ? "active_party" : "active_solo",
        mutationMode: existing ? "update" : "insert",
        action,
        capacityDelta,
        requiresPartyValidation: targetMode === "party",
      });
    });
  }

  it("rejects a registration locked by team assignment", () => {
    expect(
      resolveOwnedRegistrationTransition(
        { isValid: true, participationMode: "party", teamName: "Team A" },
        "solo",
      ),
    ).toEqual({
      allowed: false,
      previousState: "locked",
      code: "REGISTRATION_LOCKED",
    });
  });
});
