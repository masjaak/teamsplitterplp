import { describe, expect, it } from "vitest";
import {
  initialUpcomingImageLoadState,
  transitionUpcomingImageLoad,
} from "./upcomingImageLoading";

describe("Upcoming Event image loading state", () => {
  it("loads only the first visible image initially", () => {
    expect(initialUpcomingImageLoadState(3)).toEqual({ loadedIndexes: [0] });
  });

  it("loads a slide when it becomes selected without refetching prior slides", () => {
    const state = transitionUpcomingImageLoad(initialUpcomingImageLoadState(3), {
      type: "slide_selected",
      index: 1,
      slideCount: 3,
    });
    expect(state.loadedIndexes).toEqual([0, 1]);
    expect(
      transitionUpcomingImageLoad(state, {
        type: "slide_selected",
        index: 1,
        slideCount: 3,
      }),
    ).toBe(state);
  });

  it("rejects invalid slide indexes", () => {
    expect(() =>
      transitionUpcomingImageLoad(initialUpcomingImageLoadState(2), {
        type: "slide_selected",
        index: 2,
        slideCount: 2,
      }),
    ).toThrow("slide index");
  });
});
