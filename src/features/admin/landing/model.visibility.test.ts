import { describe, expect, it } from "vitest";
import { mergeLandingAssetRows } from "../../../../convex/landingAssetDefinitions";
import { groupLandingAssets, visibleLandingAssets, type LandingAssetRow } from "./model";

const all = mergeLandingAssetRows([]).map(
  (asset) => ({ ...asset, images: [], imageUrl: null }) as unknown as LandingAssetRow,
);

// Worker-only slots with no page consumer stay in data/backend but are not editable in Admin.
// Upcoming Event *slides* (Member Home) are a separate list and are unaffected.
describe("Admin Landing Assets visible slots", () => {
  it("hides the four no-consumer worker slots", () => {
    expect(visibleLandingAssets(all)?.map((asset) => asset.slotKey)).toEqual([
      "community_visual",
      "mabar_moment_visual",
      "app_preview_visual",
      "community_editorial_visual",
      "photo_story_visual",
    ]);
  });

  it("drops the empty Hero group and keeps Upcoming Event slides", () => {
    const sections = groupLandingAssets(visibleLandingAssets(all)).map((group) => group.section);
    expect(sections).not.toContain("Hero");
    expect(sections).toContain("Upcoming Event");
  });

  it("passes through undefined while loading", () => {
    expect(visibleLandingAssets(undefined)).toBeUndefined();
  });
});
