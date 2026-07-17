import { describe, expect, it } from "vitest";
import {
  UPCOMING_EVENT_SECTION_KEY,
  LEGACY_UPCOMING_EVENT_SLIDES,
  isUpcomingEventSlide,
  sortUpcomingEventSlides,
  selectPublicUpcomingEventSlides,
  canActivateUpcomingEventSlide,
  buildUpcomingEventInitializationPlan,
  normalizePublicUpcomingEventSlide,
  type UpcomingEventSlideLike,
} from "./landingUpcomingEventSlides";

function makeSlide(
  id: string,
  overrides: Partial<UpcomingEventSlideLike> = {},
): UpcomingEventSlideLike {
  return {
    id,
    slotKey: id,
    label: "Slide " + id,
    altText: "Banner " + id,
    isActive: true,
    createdAt: 1000,
    updatedAt: 1000,
    hasImage: true,
    imageUrl: `https://example.com/${id}.jpg`,
    ...overrides,
  };
}

describe("isUpcomingEventSlide", () => {
  it("detects legacy charity match by slotKey", () => {
    expect(
      isUpcomingEventSlide({ slotKey: "upcoming_event_charity_match", slideKey: undefined, sectionKey: undefined }),
    ).toBe(true);
  });

  it("detects legacy perang bintang by slotKey", () => {
    expect(
      isUpcomingEventSlide({ slotKey: "upcoming_event_perang_bintang", slideKey: undefined, sectionKey: undefined }),
    ).toBe(true);
  });

  it("detects dynamic slides by sectionKey", () => {
    expect(
      isUpcomingEventSlide({ slotKey: "some_key", slideKey: "some_key", sectionKey: UPCOMING_EVENT_SECTION_KEY }),
    ).toBe(true);
  });

  it("rejects non-upcoming-event slots", () => {
    expect(
      isUpcomingEventSlide({ slotKey: "hero_visual", slideKey: undefined, sectionKey: undefined }),
    ).toBe(false);
  });
});

describe("sortUpcomingEventSlides", () => {
  it("returns empty array for undefined input", () => {
    expect(sortUpcomingEventSlides(undefined)).toEqual([]);
  });

  it("returns empty array for empty input", () => {
    expect(sortUpcomingEventSlides([])).toEqual([]);
  });

  it("sorts legacy slides by legacy order when sortOrder is missing", () => {
    const slides = [
      makeSlide("upcoming_event_perang_bintang", { sortOrder: undefined as unknown as number }),
      makeSlide("upcoming_event_charity_match", { sortOrder: undefined as unknown as number }),
    ];
    const sorted = sortUpcomingEventSlides(slides);
    expect(sorted.map((s) => s.id)).toEqual([
      "upcoming_event_charity_match",
      "upcoming_event_perang_bintang",
    ]);
  });

  it("sorts by sortOrder when present", () => {
    const slides = [
      makeSlide("slide_a", { sortOrder: 5 }),
      makeSlide("slide_b", { sortOrder: 1 }),
      makeSlide("slide_c", { sortOrder: 3 }),
    ];
    const sorted = sortUpcomingEventSlides(slides);
    expect(sorted.map((s) => s.id)).toEqual(["slide_b", "slide_c", "slide_a"]);
  });
});

describe("selectPublicUpcomingEventSlides", () => {
  it("filters out slides that are inactive, missing image, or missing imageUrl", () => {
    const slides = [
      makeSlide("active_ok", { isActive: true, hasImage: true, imageUrl: "https://example.com/a.jpg" }),
      makeSlide("inactive", { isActive: false, hasImage: true, imageUrl: "https://example.com/b.jpg" }),
      makeSlide("no_image", { isActive: true, hasImage: false, imageUrl: null }),
      makeSlide("no_url", { isActive: true, hasImage: true, imageUrl: null }),
    ];
    const selected = selectPublicUpcomingEventSlides(slides);
    expect(selected.map((s) => s.id)).toEqual(["active_ok"]);
  });

  it("handles undefined input gracefully", () => {
    expect(selectPublicUpcomingEventSlides(undefined)).toEqual([]);
  });

  it("bounds the public carousel while preserving dynamic slide order", () => {
    const slides = Array.from({ length: 20 }, (_, index) =>
      makeSlide(`dynamic-${index}`, { sortOrder: index }),
    );
    expect(selectPublicUpcomingEventSlides(slides)).toHaveLength(8);
    expect(selectPublicUpcomingEventSlides(slides).map((slide) => slide.id)).toEqual(
      slides.slice(0, 8).map((slide) => slide.id),
    );
  });
});

describe("normalizePublicUpcomingEventSlide", () => {
  it("uses a deterministic opaque key and nulls optional public fields", () => {
    expect(
      normalizePublicUpcomingEventSlide({
        id: "internal-document-id",
        slotKey: "upcoming_event_charity_match",
        label: "Charity Match",
        altText: "Banner",
        isActive: true,
        createdAt: 1,
        updatedAt: 2,
        hasImage: true,
      }),
    ).toEqual({
      id: "upcoming_event_charity_match",
      slideKey: "upcoming_event_charity_match",
      label: "Charity Match",
      description: "",
      altText: "Banner",
      caption: null,
      imageUrl: null,
      mobileImageUrl: null,
      title: "Charity Match",
      subtitle: null,
      desktopImageUrl: null,
      isActive: true,
      order: 0,
      actionUrl: null,
      sortOrder: 0,
      createdAt: 1,
      updatedAt: 2,
    });
  });
});

describe("canActivateUpcomingEventSlide", () => {
  it("rejects activation when label is empty", () => {
    const result = canActivateUpcomingEventSlide({ label: "", altText: "alt", hasImage: true });
    expect(result.ok).toBe(false);
  });

  it("rejects activation when altText is empty", () => {
    const result = canActivateUpcomingEventSlide({ label: "Label", altText: "", hasImage: true });
    expect(result.ok).toBe(false);
  });

  it("rejects activation when hasImage is false", () => {
    const result = canActivateUpcomingEventSlide({ label: "Label", altText: "alt", hasImage: false });
    expect(result.ok).toBe(false);
  });

  it("allows activation when all requirements are met", () => {
    const result = canActivateUpcomingEventSlide({ label: "Label", altText: "alt", hasImage: true });
    expect(result.ok).toBe(true);
  });
});

describe("buildUpcomingEventInitializationPlan", () => {
  it("creates missing legacy slides and patches existing ones that need updates", () => {
    const slides = [
      makeSlide("upcoming_event_charity_match", {
        slotKey: "upcoming_event_charity_match",
        slideKey: undefined,
        sectionKey: undefined,
        sortOrder: undefined,
      }),
    ];
    const plan = buildUpcomingEventInitializationPlan(slides);
    expect(plan.toPatch.length).toBeGreaterThanOrEqual(1);
    expect(plan.toCreate.length).toBeGreaterThanOrEqual(1);
  });

  it("returns empty create/patch arrays when all legacy slides already match", () => {
    const slides = LEGACY_UPCOMING_EVENT_SLIDES.map((legacy) =>
      makeSlide(legacy.slideKey, {
        slotKey: legacy.slideKey,
        slideKey: legacy.slideKey,
        sectionKey: UPCOMING_EVENT_SECTION_KEY,
        sortOrder: legacy.sortOrder,
      }),
    );
    const plan = buildUpcomingEventInitializationPlan(slides);
    expect(plan.toPatch).toEqual([]);
    expect(plan.toCreate).toEqual([]);
  });
});
