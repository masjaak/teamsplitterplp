import { describe, expect, it } from "vitest";
import {
  buildLandingReviews,
  transitionReviewMotion,
  type ReviewMotionState,
} from "./landingReviewUtils";

const review = (index: number) => ({
  displayName: `Pak ${index}`,
  username: `pak-${index}`,
  roleLabel: "Member PLP",
  reviewText: `Review aman ${index}`,
});

describe("public landing refinement contracts", () => {
  it("passes every valid canonical review through without a presentation cap", () => {
    const reviews = Array.from({ length: 24 }, (_, index) => review(index));
    reviews.push({ ...review(24), reviewText: "" });

    expect(buildLandingReviews(reviews)).toHaveLength(24);
    expect(buildLandingReviews(reviews).map((item) => item.displayName)).toContain("Pak 23");
  });

  it("models review motion as auto, paused, or reduced without hiding the source list", () => {
    const transitions: Array<
      [ReviewMotionState, "pause" | "resume" | "reduce" | "restore", ReviewMotionState]
    > = [
      ["auto", "pause", "paused"],
      ["paused", "resume", "auto"],
      ["auto", "reduce", "reduced"],
      ["paused", "reduce", "reduced"],
      ["reduced", "resume", "reduced"],
      ["reduced", "restore", "auto"],
    ];

    for (const [state, event, expected] of transitions) {
      expect(transitionReviewMotion(state, event)).toBe(expected);
    }
    expect(buildLandingReviews([review(0)])).toHaveLength(1);
  });
});
