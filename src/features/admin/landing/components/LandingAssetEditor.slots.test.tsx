// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LandingAssetRow } from "../model";

vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { LandingAssetEditor } from "./LandingAssetEditor";

afterEach(cleanup);

const asset = (slotKey: string, label: string) =>
  ({
    _id: null,
    slotKey,
    title: label,
    label,
    section: "Community",
    description: "",
    recommendedRatio: "16:9",
    helperText: "",
    isRequired: false,
    altText: "",
    caption: "",
    isActive: true,
    imageUrl: null,
    images: [],
    hasImage: false,
    sliderActive: false,
    updatedAt: null,
  }) as unknown as LandingAssetRow;

const uploads = () =>
  screen.getAllByRole("button").map((b) => b.textContent ?? "").filter((t) => t.includes("Upload"));

// Two-image slots (backend imageSlot 1|2): tournament, mabar, landing photo stories. Others: one image.
describe("LandingAssetEditor image slots", () => {
  it.each(["photo_story_visual", "tournament_visual", "mabar_moment_visual"])(
    "offers Image 1 and Image 2 uploads for %s",
    (slotKey) => {
      render(<LandingAssetEditor adminToken="t" asset={asset(slotKey, "Slot")} />);
      expect(uploads().some((t) => t.includes("Upload Image 1"))).toBe(true);
      expect(uploads().some((t) => t.includes("Image 2"))).toBe(true);
    },
  );

  it.each(["community_editorial_visual", "hero_visual"])("keeps a single upload for %s", (slotKey) => {
    render(<LandingAssetEditor adminToken="t" asset={asset(slotKey, "Satu Foto")} />);
    expect(uploads()).toHaveLength(1);
    expect(uploads()[0]).toContain("Upload Satu Foto");
  });
});
