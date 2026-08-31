import { describe, expect, it } from "vitest";
import {
  transitionPublicReveal,
  type PublicRevealEvent,
  type PublicRevealState,
} from "./landingMotion";

describe("public reveal motion state machine", () => {
  it("reveals once and keeps the state terminal", () => {
    const transitions: Array<[PublicRevealState, PublicRevealEvent, PublicRevealState]> = [
      ["waiting", "intersect", "visible"],
      ["waiting", "reduced", "visible"],
      ["waiting", "unsupported", "visible"],
      ["visible", "intersect", "visible"],
      ["visible", "unsupported", "visible"],
    ];

    for (const [state, event, expected] of transitions) {
      expect(transitionPublicReveal(state, event)).toBe(expected);
    }
  });

  it("ignores invalid runtime events", () => {
    expect(transitionPublicReveal("waiting", "unknown" as PublicRevealEvent)).toBe("waiting");
    expect(transitionPublicReveal("visible", "unknown" as PublicRevealEvent)).toBe("visible");
  });
});
