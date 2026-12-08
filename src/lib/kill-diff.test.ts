import { describe, expect, it } from "vitest";
import { formatKillDiff } from "./kill-diff";

describe("formatKillDiff", () => {
  it("signs non-zero values and keeps a real zero as 0", () => {
    expect([
      formatKillDiff(48),
      formatKillDiff(-54),
      formatKillDiff(0),
      formatKillDiff(undefined),
    ]).toEqual(["+48", "−54", "0", ""]);
  });
});
