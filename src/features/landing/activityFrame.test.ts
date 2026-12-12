import { describe, expect, it } from "vitest";
import { activityFrame, desktopActivityGeometry, shouldEnhanceActivity } from "./activityFrame";

// Static → enhanced on fitting desktop; focus/reduced motion restore static.
// Enhanced progress settles A at 0, B at .38, C at .76; entering layers are inert.
describe("native V02 featured stack", () => {
  it("settles one foreground card and keeps incoming layers inactive", () => {
    expect(activityFrame(0, 3).active).toBe(0);
    expect(activityFrame(0.2, 3).active).toBe(-1);
    expect(activityFrame(0.4, 3).active).toBe(1);
    expect(activityFrame(0.8, 3).active).toBe(2);
  });
  it("bounds the featured prefix and shortens two-card progression", () => {
    expect(activityFrame(1, 20).cards).toHaveLength(3);
    expect(activityFrame(1, 2).active).toBe(1);
    expect(activityFrame(1, 1).active).toBe(0);
    expect(activityFrame(0, 0).cards).toHaveLength(0);
  });
  it("is reversible and clamps restored scroll positions", () => {
    const first = activityFrame(0.5, 3);
    activityFrame(1, 3);
    expect(activityFrame(0.5, 3)).toEqual(first);
    expect(activityFrame(-1, 3)).toEqual(activityFrame(0, 3));
    expect(activityFrame(2, 3)).toEqual(activityFrame(1, 3));
  });
  it("uses viewport-sized entry travel and card overlap for mobile stacks", () => {
    expect(activityFrame(0.12, 3, 844, 40).cards[1].y).toBe(884);
    expect(activityFrame(0.38, 3, 844, 40).cards[1].y).toBe(40);
    expect(activityFrame(0.76, 3, 844, 40).cards[2].y).toBe(80);
  });
  it("enhances mobile and tablet stacks while preserving keyboard and reduced-motion fallbacks", () => {
    expect(shouldEnhanceActivity(375, 844, 480, 3, false, false)).toBe(true);
    expect(shouldEnhanceActivity(768, 768, 520, 3, false, false)).toBe(true);
    expect(shouldEnhanceActivity(375, 550, 480, 3, false, false)).toBe(false);
    expect(shouldEnhanceActivity(375, 844, 480, 3, true, false)).toBe(false);
    expect(shouldEnhanceActivity(375, 844, 480, 3, false, true)).toBe(false);
    expect(shouldEnhanceActivity(375, 844, 480, 1, false, false)).toBe(false);
  });
  // Regression 2026-12-12: desktop cards measure 576px static but 600px enhanced (min-height).
  // At 736-759px windows each mode disabled the other on every frame: the copy flickered, the
  // section height above merch/reviews/closing swung by ~1100px and the marquee snapped back.
  it("decides desktop enhancement the same way in both modes", () => {
    for (const height of [640, 700, 712, 736, 740, 759, 760, 800, 900]) {
      const { cardMin } = desktopActivityGeometry(height);
      expect(shouldEnhanceActivity(1440, height, 576, 3, false, false)).toBe(
        shouldEnhanceActivity(1440, height, Math.max(576, cardMin), 3, false, false),
      );
    }
  });
  // Phase 7: short laptop windows (712-759px) got a plain list; the stage now fits the window.
  it("stacks on short desktop windows whenever the cards fit", () => {
    expect(shouldEnhanceActivity(1440, 740, 576, 3, false, false)).toBe(true);
    expect(shouldEnhanceActivity(1440, 712, 576, 3, false, false)).toBe(true);
    expect(shouldEnhanceActivity(1440, 700, 576, 3, false, false)).toBe(false);
    expect(shouldEnhanceActivity(1024, 660, 512, 3, false, false)).toBe(true);
  });
  it("keeps the approved desktop stage from 760px up and fits it below", () => {
    expect(desktopActivityGeometry(900)).toEqual({ top: 80, stage: 760, cardMin: 600 });
    expect(desktopActivityGeometry(760)).toEqual({ top: 80, stage: 760, cardMin: 600 });
    expect(desktopActivityGeometry(740)).toEqual({ top: 16, stage: 708, cardMin: 548 });
  });
});
