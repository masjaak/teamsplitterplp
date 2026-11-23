import { describe, expect, it } from "vitest";
import { portalFrame } from "./hall/portalFrame";
import { transitionHallScene, type HallSceneState } from "./hall/hallSceneState";
import { advanceHeroProgress, sectionProgress } from "./hall/heroProgress";

describe("one bounded, reversible Hall portal geometry", () => {
  it("keeps the approved origin, midpoint and fullscreen endpoint", () => {
    expect(portalFrame(0.3, 1440, 900)).toMatchObject({ x: 480, y: 600, width: 480, height: 112 });
    expect(portalFrame(0.5, 1440, 900)).toMatchObject({ x: 210, y: 300, width: 1020, height: 500 });
    expect(portalFrame(0.8, 1440, 900)).toMatchObject({ x: 0, y: 0, width: 1440, height: 900 });
  });

  it.each([
    [320, 740],
    [360, 800],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1440, 900],
  ])("stays inside the %i×%i viewport at every stage", (width, height) => {
    for (let step = 0; step <= 100; step += 1) {
      const frame = portalFrame(step / 100, width, height);
      expect(frame.x).toBeGreaterThanOrEqual(0);
      expect(frame.y).toBeGreaterThanOrEqual(0);
      expect(frame.x + frame.width).toBeLessThanOrEqual(width + 0.01);
      expect(frame.y + frame.height).toBeLessThanOrEqual(height + 0.01);
    }
  });

  it("returns identical geometry when scroll progress reverses", () => {
    const progress = [0, 0.2, 0.35, 0.5, 0.7, 0.8, 1];
    const forward = progress.map((value) => portalFrame(value, 390, 844));
    const reverse = [...progress].reverse().map((value) => portalFrame(value, 390, 844));
    expect(reverse).toEqual([...forward].reverse());
    expect(portalFrame(0.7, 390, 844).title).toBeGreaterThan(0);
  });

  it("maps scroll to a bounded stage and advances without overshoot", () => {
    expect(sectionProgress(150, 100, 100)).toBe(0.5);
    expect(sectionProgress(250, 100, 100)).toBe(1);
    expect(sectionProgress(50, 100, 0)).toBe(0);
    expect(advanceHeroProgress(0.2, 0.8, 16, false)).toBe(0.2);
    expect(advanceHeroProgress(0.2, 0.8, 16, true)).toBeGreaterThan(0.2);
    expect(advanceHeroProgress(0.2, 0.8, 16, true)).toBeLessThan(0.8);
    expect(advanceHeroProgress(0.2, 0.8, 500, true, true)).toBe(0.8);
  });
});

describe("Hall scene loading state machine", () => {
  const transitions: Array<[HallSceneState, string, HallSceneState]> = [
    ["poster", "load", "loading"],
    ["poster", "reduce", "reduced"],
    ["loading", "ready", "ready"],
    ["loading", "fail", "fallback"],
    ["ready", "context-lost", "fallback"],
    ["fallback", "context-restored", "loading"],
    ["reduced", "restore", "poster"],
    ["reduced", "restore-ready", "ready"],
    ["ready", "dispose", "disposed"],
  ];

  it.each(transitions)("allows %s + %s → %s", (state, event, expected) => {
    expect(transitionHallScene(state, event as never)).toBe(expected);
  });

  it.each([
    ["poster", "ready"],
    ["loading", "context-restored"],
    ["fallback", "ready"],
    ["reduced", "ready"],
    ["disposed", "load"],
  ])("rejects invalid transition %s + %s", (state, event) => {
    expect(transitionHallScene(state as HallSceneState, event as never)).toBeNull();
  });
});
