import { describe, expect, it } from "vitest";
import {
  buildUpcomingEventInitializationPlan,
  canActivateUpcomingEventSlide,
  reorderUpcomingEventSlides,
  selectPublicUpcomingEventSlides,
  sortUpcomingEventSlides,
  type UpcomingEventSlideLike,
} from "./landingUpcomingEventSlides";

function slide(overrides: Partial<UpcomingEventSlideLike> = {}): UpcomingEventSlideLike {
  return {
    id: "slide-a",
    slotKey: "upcoming_event_slide_a",
    slideKey: "upcoming_event_slide_a",
    sectionKey: "upcoming_event",
    label: "Slide A",
    altText: "Banner slide A",
    isActive: true,
    sortOrder: 0,
    createdAt: 1,
    updatedAt: 1,
    hasImage: true,
    imageUrl: "https://example.com/a.jpg",
    ...overrides,
  };
}

describe("dynamic landing Upcoming Event slides", () => {
  it("preserves both legacy slides and initializes them once without duplicates", () => {
    const legacy = [
      slide({
        id: "charity",
        slotKey: "upcoming_event_charity_match",
        slideKey: undefined,
        label: "Banner Charity Match",
        sortOrder: undefined,
      }),
      slide({
        id: "stars",
        slotKey: "upcoming_event_perang_bintang",
        slideKey: undefined,
        label: "Banner Perang Bintang",
        sortOrder: undefined,
      }),
    ];

    const first = buildUpcomingEventInitializationPlan(legacy);
    expect(first.toCreate).toEqual([]);
    expect(first.toPatch.map((entry) => entry.id)).toEqual(["charity", "stars"]);
    expect(first.toPatch.map((entry) => entry.sortOrder)).toEqual([0, 1]);

    const migrated = legacy.map((item, index) => ({
      ...item,
      slideKey: item.slotKey,
      sortOrder: index,
    }));
    const second = buildUpcomingEventInitializationPlan(migrated);
    expect(second.toCreate).toEqual([]);
    expect(second.toPatch).toEqual([]);
  });

  it("creates only a missing legacy slide during initialization", () => {
    const plan = buildUpcomingEventInitializationPlan([
      slide({ slotKey: "upcoming_event_charity_match", slideKey: undefined }),
    ]);

    expect(plan.toCreate).toHaveLength(1);
    expect(plan.toCreate[0]).toMatchObject({
      slideKey: "upcoming_event_perang_bintang",
      label: "Banner Perang Bintang",
      sortOrder: 1,
    });
  });

  it("supports more than two slides and filters inactive or invalid slides publicly", () => {
    const selected = selectPublicUpcomingEventSlides([
      slide({ id: "third", sortOrder: 0, label: "Third" }),
      slide({ id: "charity", sortOrder: 1, label: "Charity" }),
      slide({ id: "inactive", sortOrder: 2, isActive: false }),
      slide({ id: "missing-image", sortOrder: 3, hasImage: false, imageUrl: null }),
      slide({ id: "stars", sortOrder: 4, label: "Stars" }),
    ]);

    expect(selected.map((item) => item.id)).toEqual(["third", "charity", "stars"]);
  });

  it("rejects incomplete activation", () => {
    expect(canActivateUpcomingEventSlide(slide())).toEqual({ ok: true });
    expect(canActivateUpcomingEventSlide(slide({ label: "" }))).toMatchObject({ ok: false });
    expect(canActivateUpcomingEventSlide(slide({ altText: "" }))).toMatchObject({ ok: false });
    expect(canActivateUpcomingEventSlide(slide({ hasImage: false }))).toMatchObject({ ok: false });
  });

  it("reorders every slide without duplication or loss", () => {
    const rows = [
      slide({ id: "a", sortOrder: 0 }),
      slide({ id: "b", sortOrder: 1 }),
      slide({ id: "c", sortOrder: 2 }),
    ];
    const reordered = reorderUpcomingEventSlides(rows, ["c", "a", "b"]);

    expect(reordered.map((item) => `${item.id}:${item.sortOrder}`)).toEqual(["c:0", "a:1", "b:2"]);
    expect(sortUpcomingEventSlides(reordered).map((item) => item.id)).toEqual(["c", "a", "b"]);
    expect(() => reorderUpcomingEventSlides(rows, ["a", "a", "b"])).toThrow();
  });

  it("treats missing slide arrays as empty", () => {
    expect(sortUpcomingEventSlides(undefined)).toEqual([]);
    expect(selectPublicUpcomingEventSlides(undefined)).toEqual([]);
  });

  it("keeps non-Upcoming Event records out of initialization", () => {
    const plan = buildUpcomingEventInitializationPlan([
      slide({
        id: "hero",
        slotKey: "hero_visual",
        slideKey: undefined,
        sectionKey: undefined,
      }),
    ]);

    expect(plan.toPatch).toEqual([]);
    expect(plan.toCreate).toHaveLength(2);
  });
});
