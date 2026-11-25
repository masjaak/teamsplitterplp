import { describe, expect, it } from "vitest";
import { publishedActivityArchive } from "./landingActivityArchive";

describe("public Activity archive media", () => {
  it("uses browser-loadable assets rather than server filesystem URLs", () => {
    expect(publishedActivityArchive).toHaveLength(3);
    for (const activity of publishedActivityArchive) {
      expect(activity.imageUrl).not.toMatch(/^file:/);
      expect(activity.imageUrl).toMatch(/^(?:https?:\/\/|\/)/);
    }
  });
});
