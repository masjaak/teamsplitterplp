import { describe, expect, it } from "vitest";
import { rebaseStoryProgress, storyIndex } from "./photoStoryProgress";

describe("one reversible photo-story progress owner", () => {
  it("settles each dynamic stage and reverses without timers", () => {
    for (const count of [1, 2, 3, 8]) {
      expect(storyIndex(0, count)).toBe(0);
      expect(storyIndex(1, count)).toBe(Math.min(count, 3) - 1);
      const forward = [0, 0.2, 0.5, 0.8, 1].map((p) => storyIndex(p, count));
      expect([1, 0.8, 0.5, 0.2, 0].map((p) => storyIndex(p, count))).toEqual(
        [...forward].reverse(),
      );
    }
    expect(storyIndex(0.5, 0)).toBe(-1);
  });

  it("anchors manual selection continuously to both scroll directions", () => {
    const anchor = { physical: 0.3, selected: 0.7 };
    expect(rebaseStoryProgress(0.3, anchor)).toBe(0.7);
    expect(rebaseStoryProgress(0.31, anchor)).toBeGreaterThan(0.7);
    expect(rebaseStoryProgress(0.29, anchor)).toBeLessThan(0.7);
    expect(rebaseStoryProgress(0, anchor)).toBe(0);
    expect(rebaseStoryProgress(1, anchor)).toBe(1);
  });
});
