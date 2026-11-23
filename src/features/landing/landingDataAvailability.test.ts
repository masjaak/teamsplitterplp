import { describe, expect, it } from "vitest";
import { landingDataAvailability, landingDataPending } from "./landingDataAvailability";

describe("public landing query availability", () => {
  it("keeps any unresolved public read pending but treats null as a resolved empty value", () => {
    expect(landingDataPending([[], null, 0, false])).toBe(false);
    expect(landingDataPending([[], null, undefined])).toBe(true);
  });

  it.each([
    [false, false, "ready"],
    [true, false, "loading"],
    [true, true, "unavailable"],
    [false, true, "ready"],
  ] as const)("maps pending=%s and slow=%s to %s", (pending, slow, expected) => {
    expect(landingDataAvailability(pending, slow)).toBe(expected);
  });
});
