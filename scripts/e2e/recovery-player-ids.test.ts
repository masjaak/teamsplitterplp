import { describe, expect, it } from "vitest";
import { parseRecoveryPlayerIds } from "./recovery-player-ids";

describe("ledgered recovery player IDs", () => {
  it("accepts a bounded list of unique IDs", () => {
    expect(parseRecoveryPlayerIds('["player-a","player-b"]')).toEqual(["player-a", "player-b"]);
  });

  it("rejects malformed, blank, duplicate, and oversized lists", () => {
    expect(() => parseRecoveryPlayerIds("not-json")).toThrow("JSON array");
    expect(() => parseRecoveryPlayerIds('["player-a",""]')).toThrow("malformed");
    expect(() => parseRecoveryPlayerIds('["player-a","player-a"]')).toThrow("unique");
    const oversized = Array.from({ length: 513 }, (_, index) => `player-${index}`);
    expect(() => parseRecoveryPlayerIds(JSON.stringify(oversized))).toThrow("cleanup bound");
  });
});
