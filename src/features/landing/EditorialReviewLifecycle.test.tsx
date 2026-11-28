// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EditorialReviews } from "./EditorialReviews";

// auto -> pointer pagination -> auto (new full reading interval, focus retained).
// auto -> keyboard focus / offscreen -> paused -> blur / visible -> auto.
// Explicit stop and reduced motion retain priority over pointer pagination.
// Equivalent data renders do not restart the clock; removed records cannot advance.
const reviews = [0, 1, 2].map((i) => ({
  username: `@author${i}`,
  displayName: `Author ${i}`,
  roleLabel: "Member PLP",
  reviewText: `Review ${i}`,
  createdAt: i,
}));
const current = () => document.querySelector("figure:not([aria-hidden]) blockquote")?.textContent;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IntersectionObserver", undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("resumes after a real pointer pagination click without requiring blur", () => {
  render(<EditorialReviews reviews={reviews} loading={false} />);
  const dot = screen.getByRole("button", { name: "Ulasan Author 1" });
  act(() => dot.focus());
  fireEvent.click(dot, { detail: 1 });
  act(() => vi.advanceTimersByTime(7000));
  expect(current()).toBe("Review 2");
  expect(document.activeElement).toBe(dot);
});

it("keeps the autoplay clock across equivalent data renders and uses the latest record", () => {
  const { rerender } = render(<EditorialReviews reviews={reviews} loading={false} />);
  for (let i = 0; i < 6; i++) {
    act(() => vi.advanceTimersByTime(1000));
    rerender(
      <EditorialReviews
        reviews={reviews.map((r) => ({ ...r, reviewText: `${r.reviewText} updated` }))}
        loading={false}
      />,
    );
  }
  act(() => vi.advanceTimersByTime(1000));
  expect(current()).toBe("Review 1 updated");
});

it("retains both complete stories for the visible slide interval before removing the outgoing one", () => {
  render(<EditorialReviews reviews={reviews} loading={false} />);
  act(() => vi.advanceTimersByTime(7000));
  expect(document.querySelector(".plp-editorial-review-story.is-entering")).not.toBeNull();
  expect(document.querySelectorAll(".plp-editorial-quote-mark")).toHaveLength(1);
  expect(
    document.querySelector(".plp-editorial-review-story .plp-editorial-quote-mark"),
  ).toBeNull();
  act(() => vi.advanceTimersByTime(250));
  expect(document.querySelector(".plp-editorial-review-story.is-leaving")).not.toBeNull();
  act(() => vi.advanceTimersByTime(170));
  expect(document.querySelector(".plp-editorial-review-story.is-leaving")).toBeNull();
});

it("preserves keyboard and explicit pause priority through pointer selection", () => {
  render(<EditorialReviews reviews={reviews} loading={false} />);
  const dot = screen.getByRole("button", { name: "Ulasan Author 1" });
  act(() => dot.focus());
  fireEvent.click(dot, { detail: 0 });
  act(() => vi.advanceTimersByTime(14000));
  expect(current()).toBe("Review 1");
  act(() => dot.blur());
  act(() => vi.advanceTimersByTime(7000));
  expect(current()).toBe("Review 2");
  fireEvent.click(screen.getByRole("button", { name: "Jeda putar ulasan" }));
  fireEvent.click(screen.getByRole("button", { name: "Ulasan Author 0" }), { detail: 1 });
  act(() => vi.advanceTimersByTime(14000));
  expect(current()).toBe("Review 0");
});

it("owns one timer, pauses offscreen, drops removed records and cleans up on unmount", () => {
  let visible: (entries: { isIntersecting: boolean }[]) => void;
  const disconnect = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: typeof visible) {
        visible = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  const { rerender, unmount } = render(<EditorialReviews reviews={reviews} loading={false} />);
  expect(vi.getTimerCount()).toBe(0);
  act(() => visible([{ isIntersecting: true }]));
  expect(vi.getTimerCount()).toBe(1);
  act(() => visible([{ isIntersecting: false }]));
  act(() => vi.advanceTimersByTime(14000));
  expect(current()).toBe("Review 0");
  rerender(<EditorialReviews reviews={[reviews[0], reviews[2]]} loading={false} />);
  act(() => visible([{ isIntersecting: true }]));
  act(() => vi.advanceTimersByTime(7000));
  expect(current()).toBe("Review 2");
  unmount();
  expect(vi.getTimerCount()).toBe(0);
  expect(disconnect).toHaveBeenCalledOnce();
});
