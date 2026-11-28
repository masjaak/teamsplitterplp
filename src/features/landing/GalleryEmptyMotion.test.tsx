// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, act } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LandingPhotoStories } from "./LandingPhotoStories";
import type { ComponentProps } from "react";
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: ComponentProps<"a"> & { to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
// All media states share entry -> slide 1 -> slide 2 -> slide 3 hold -> release.
// Reverse uses the same scroll progress; manual selection rebases it. Reduced motion is manual.
it("pins three empty presentation slides and changes the visible pending state manually", async () => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    top: 0,
    height: window.innerHeight,
  } as DOMRect);
  render(<LandingPhotoStories collection={{ status: "empty" }} />);
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  expect(document.querySelector(".plp-photo-track")?.getAttribute("data-scroll-driven")).toBe(
    "true",
  );
  const buttons = screen.getAllByRole("button");
  expect(buttons).toHaveLength(3);
  fireEvent.click(buttons[1]);
  expect(buttons[1].getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector(".plp-photo-story:not([aria-hidden])")?.textContent).toContain(
    "02",
  );
});

it("replaces a numbered pending slot without resetting its selected presentation position", () => {
  const { rerender } = render(<LandingPhotoStories collection={{ status: "empty" }} />);
  fireEvent.click(screen.getAllByRole("button")[2]);
  rerender(
    <LandingPhotoStories
      collection={{
        status: "ready",
        items: [
          {
            id: "3",
            label: "Published photo",
            altText: "Approved photo",
            description: "",
            imageUrl: "https://example.com/photo.webp",
          },
        ],
      }}
    />,
  );
  expect(
    screen.getByRole("button", { name: "Published photo Dipilih" }).getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByRole("img", { name: "Approved photo" }).getAttribute("src")).toBe(
    "https://example.com/photo.webp",
  );
});
