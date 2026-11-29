// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LANDING_SLOT_KEYS, SLOT_DEFAULTS } from "../../../convex/landingAssetDefinitions";
import { LANDING_PUBLISHED_AFTER, parsePublishedLandingSlots } from "./landingPublicApi";
import { CommunityEditorial } from "./LandingReleaseA";

afterEach(cleanup);

const after = LANDING_PUBLISHED_AFTER + 1;
const row = (slotKey: string, patch: Record<string, unknown> = {}) => ({
  slotKey,
  active: true,
  imageUrl: "https://media.example/a.webp",
  images: [
    { imageUrl: "https://media.example/a.webp", altText: "Alt A", caption: "Caption A" },
    { imageUrl: "https://media.example/b.webp", altText: "Alt B", caption: null },
  ],
  updatedAt: after,
  imageUploadedAt: after,
  ...patch,
});
const body = (value: unknown) => ({ status: "success", value });

// Slot states: inactive / no image / updatedAt ≤ cutoff / malformed → not published (bundled
// fallback or empty state stays); active + image + updatedAt > cutoff → published.
describe("Landing Assets slots for the landing editorial image and photo stories", () => {
  it("registers both slots in Admin Landing Assets with label, ratio and helper text", () => {
    for (const slotKey of ["community_editorial_visual", "photo_story_visual"] as const) {
      expect(LANDING_SLOT_KEYS).toContain(slotKey);
      expect(SLOT_DEFAULTS[slotKey].label).toBeTruthy();
      expect(SLOT_DEFAULTS[slotKey].recommendedRatio).toMatch(/^\d+:\d+$/);
      expect(SLOT_DEFAULTS[slotKey].helperText).toBeTruthy();
      // No invented caption: the public caption comes only from what the admin enters.
      expect(SLOT_DEFAULTS[slotKey].caption).toBe("");
    }
  });

  it("publishes only active slots with an image updated after the cutoff", () => {
    const slots = parsePublishedLandingSlots(
      body([
        row("community_editorial_visual"),
        row("photo_story_visual", { active: false }),
        row("hero_visual", { imageUploadedAt: LANDING_PUBLISHED_AFTER }),
        // toggled/edited after the cutoff, file uploaded before it
        row("mabar_moment_visual", { imageUploadedAt: 1 }),
        row("app_preview_visual", { imageUrl: null, images: [] }),
        null,
      ]),
    );
    expect(Object.keys(slots)).toEqual(["community_editorial_visual"]);
    expect(slots.community_editorial_visual?.[0]).toEqual({
      imageUrl: "https://media.example/a.webp",
      altText: "Alt A",
      caption: "Caption A",
    });
  });

  it("returns nothing for a failed or malformed response", () => {
    expect(parsePublishedLandingSlots({ status: "error" })).toEqual({});
    expect(parsePublishedLandingSlots(body("nope"))).toEqual({});
    expect(parsePublishedLandingSlots(null)).toEqual({});
  });

  it("keeps the bundled community image and archive caption without a publication", () => {
    render(<CommunityEditorial />);
    const img = screen.getByRole("img");
    expect(img.getAttribute("src")).toBe("/images/landing-a/ngobrol.webp");
    expect(screen.getByText("Ngobrol Santai · Arsip program PLP")).toBeTruthy();
  });

  it("shows the published image with only the admin's own caption", () => {
    render(
      <CommunityEditorial
        image={{ imageUrl: "https://media.example/a.webp", altText: "Alt A", caption: null }}
      />,
    );
    expect(screen.getByRole("img").getAttribute("src")).toBe("https://media.example/a.webp");
    expect(screen.getByRole("img").getAttribute("alt")).toBe("Alt A");
    expect(screen.queryByText("Ngobrol Santai · Arsip program PLP")).toBeNull();
  });
});
