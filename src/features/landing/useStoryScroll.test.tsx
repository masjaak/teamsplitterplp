// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { useStoryScroll } from "./useStoryScroll";
function Stage() {
  const [active, setActive] = useState(0);
  const { track, stage, enhanced, select } = useStoryScroll(3, setActive);
  return (
    <div ref={track} data-testid="track" data-scroll-driven={enhanced}>
      <div ref={stage} data-testid="stage">
        Story {active + 1}
        <button onClick={() => select(2)}>Third</button>
        <button onClick={() => select(9)}>Invalid</button>
      </div>
    </div>
  );
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("traverses and reverses every hold, anchors manual selection, rejects invalid selection and exits short stages", () => {
  vi.useFakeTimers();
  let top = 0,
    height = window.innerHeight;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    return { top: this.dataset.testid === "track" ? top : 0, height } as DOMRect;
  });
  render(<Stage />);
  const scroll = (progress: number) => {
    top = -progress * 3 * height;
    act(() => {
      fireEvent.scroll(window);
      vi.advanceTimersByTime(20);
    });
  };
  for (const [progress, label] of [
    [0, "Story 1"],
    [0.4, "Story 2"],
    [0.75, "Story 3"],
    [0.99, "Story 3"],
    [1.1, "Story 3"],
    [0.4, "Story 2"],
    [0, "Story 1"],
  ] as const) {
    scroll(progress);
    expect(screen.getByText(label)).toBeTruthy();
  }
  scroll(0.4);
  fireEvent.click(screen.getByText("Third"));
  fireEvent.click(screen.getByText("Invalid"));
  expect(screen.getByText("Story 3")).toBeTruthy();
  scroll(0);
  expect(screen.getByText("Story 1")).toBeTruthy();
  height = window.innerHeight + 100;
  act(() => {
    fireEvent.resize(window);
    vi.advanceTimersByTime(20);
  });
  expect(screen.getByTestId("track").getAttribute("data-scroll-driven")).toBe("false");
});
