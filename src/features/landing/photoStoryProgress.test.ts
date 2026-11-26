import { describe, expect, it } from "vitest";
import { rebaseStoryProgress, storyIndex, storyTravel } from "./photoStoryProgress";

describe("one reversible photo-story progress owner", () => {
  it("settles every published story and reverses without timers", () => {
    for (const count of [1, 2, 3, 5]) {
      expect(storyIndex(0, count)).toBe(0);
      expect(storyIndex(1, count)).toBe(count - 1);
    }
    const forward = [0, 0.2, 0.4, 0.6, 0.8, 1].map((p) => storyIndex(p, 5));
    expect(forward).toEqual([0, 1, 2, 3, 4, 4]);
    expect([1, 0.8, 0.6, 0.4, 0.2, 0].map((p) => storyIndex(p, 5))).toEqual([...forward].reverse());
    expect(storyIndex(0.5, 0)).toBe(-1);
  });

  it.each([
    [0, 900, 0],
    [1, 900, 900],
    [2, 900, 1800],
    [5, 844, 4220],
  ])("uses one viewport of scroll travel per story: %i × %i", (count, height, travel) => {
    expect(storyTravel(count, height)).toBe(travel);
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
