import { describe, expect, it } from "vitest";
import { activityFrame } from "./activityFrame";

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
});
