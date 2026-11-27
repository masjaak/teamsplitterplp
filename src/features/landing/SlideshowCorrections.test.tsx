// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EditorialReviews } from "./EditorialReviews";
import { LandingChampions } from "./LandingChampions";

// Review states: auto --focus/hidden/offscreen/explicit stop--> paused;
// paused --all transient reasons cleared/explicit resume--> auto;
// any --reduced preference--> reduced (manual selection only).
// Selecting a dot changes identity without creating a persistent stop reason.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const reviews = [0, 1, 2, 3].map((i) => ({
  displayName: `Author ${i}`,
  roleLabel: "Member PLP",
  reviewText: `Review ${i}`,
}));
it("resumes after manual navigation and exposes a focus-only stop control", () => {
  vi.useFakeTimers();
  vi.stubGlobal("IntersectionObserver", undefined);
  const { container } = render(<EditorialReviews reviews={reviews} loading={false} />);
  expect(
    screen.getByRole("button", { name: "Jeda putar ulasan" }).classList.contains("sr-only"),
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Ulasan Author 1" }));
  for (const author of [2, 3, 0]) {
    act(() => vi.advanceTimersByTime(7000));
    expect(
      container.querySelector(".plp-editorial-review-story:not([aria-hidden]) blockquote")
        ?.textContent,
    ).toBe(`Review ${author}`);
  }
});
it("observes reviews arriving after an initially empty loading render", () => {
  let observed: Element | undefined;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe(e: Element) {
        observed = e;
      }
      disconnect() {}
    },
  );
  const { rerender } = render(<EditorialReviews reviews={[]} loading />);
  rerender(<EditorialReviews reviews={reviews} loading={false} />);
  expect(observed).toBe(screen.getByRole("region", { name: "Ulasan member PLP" }));
});
it("does not suspend reading indefinitely when a pointer is resting on the quote", () => {
  vi.useFakeTimers();
  vi.stubGlobal("IntersectionObserver", undefined);
  const { container } = render(<EditorialReviews reviews={reviews} loading={false} />);
  fireEvent.pointerEnter(screen.getByRole("region"));
  act(() => vi.advanceTimersByTime(7000));
  expect(
    container.querySelector(".plp-editorial-review-story:not([aria-hidden]) blockquote")
      ?.textContent,
  ).toBe("Review 1");
});
// Champion states: verified season 1 -> 2 -> 3 -> natural release; reverse
// uses the same progress. Invalid selection is ignored; reduced motion is manual.
it("offers each authentic season once in chronological order", () => {
  render(<LandingChampions slides={[]} />);
  const buttons = screen.getAllByRole("button");
  expect(buttons.map((b) => b.textContent)).toEqual([
    expect.stringMatching(/Push Rank RT.*Season 1/),
    expect.stringMatching(/Kredit Immortal.*Season 2/),
    expect.stringMatching(/Kerja Bakti Turtle.*Season 3/),
  ]);
  fireEvent.click(buttons[1]);
  expect(screen.getByRole("img").getAttribute("src")).toContain("season-2");
  expect(document.querySelector(".plp-champions-track .plp-champions-stage")).not.toBeNull();
});
it("retains keyboard focus when selecting a championship", () => {
  render(<LandingChampions slides={[]} />);
  const second = screen.getByRole("button", { name: /Kredit Immortal/ });
  second.focus();
  fireEvent.click(second);
  expect(document.activeElement).toBe(second);
});
it("fills missing verified seasons around a single published current winner", async () => {
  const { buildChampionShowcaseSlide } = await import("@/lib/homepage-slides");
  render(
    <LandingChampions
      slides={[
        buildChampionShowcaseSlide({
          id: "cms-season3",
          championTeamName: "Kerja Bakti Turtle",
          seasonLabel: "Season 3",
          imageUrl: "/published-season3.webp",
          isActive: true,
        }),
      ]}
    />,
  );
  expect(screen.getAllByRole("button")).toHaveLength(3);
  expect(screen.getByRole("button", { name: /Push Rank RT/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Kerja Bakti Turtle/ }));
  expect(screen.getByRole("img").getAttribute("src")).toBe("/published-season3.webp");
});
it("keeps keyboard navigation connected while the three-dot window moves through all reviews", () => {
  const many = Array.from({ length: 20 }, (_, i) => ({
    displayName: `Author ${i}`,
    roleLabel: "Member PLP",
    reviewText: `Review ${i}`,
  }));
  const { container } = render(<EditorialReviews reviews={many} loading={false} />);
  screen.getByRole("button", { name: "Ulasan Author 0" }).focus();
  for (let i = 1; i <= 20; i++) {
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(
      container.querySelector(".plp-editorial-review-story:not([aria-hidden]) blockquote")
        ?.textContent,
    ).toBe(`Review ${i % 20}`);
    expect(container.contains(document.activeElement)).toBe(true);
  }
});
it("keeps the selected season when its published artwork arrives after the verified fallback", async () => {
  const { buildChampionShowcaseSlide } = await import("@/lib/homepage-slides");
  const { rerender } = render(<LandingChampions slides={[]} />);
  fireEvent.click(screen.getByRole("button", { name: /Kerja Bakti Turtle/ }));
  rerender(
    <LandingChampions
      slides={[
        buildChampionShowcaseSlide({
          id: "published-s3",
          seasonLabel: "Season 3",
          championTeamName: "Kerja Bakti Turtle",
          imageUrl: "/published-s3.webp",
          isActive: true,
        }),
      ]}
    />,
  );
  expect(screen.getByRole("img").getAttribute("src")).toBe("/published-s3.webp");
});
