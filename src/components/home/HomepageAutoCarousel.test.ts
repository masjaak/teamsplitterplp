import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../ui/carousel", () => ({
  Carousel: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) =>
    React.createElement("div", props, children),
  CarouselContent: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) =>
    React.createElement("div", props, children),
  CarouselItem: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) =>
    React.createElement("div", props, children),
}));

import { getVisibleIndicatorIndices, HomepageAutoCarousel } from "./HomepageAutoCarousel";

const source = readFileSync(new URL("./HomepageAutoCarousel.tsx", import.meta.url), "utf8");
const homeSource = readFileSync(new URL("../HomeTab.tsx", import.meta.url), "utf8");
const championSource = readFileSync(new URL("./HomeChampionShowcase.tsx", import.meta.url), "utf8");

function renderCarousel(slideCount: number) {
  const slides = Array.from({ length: slideCount }, (_, index) => `Slide ${index + 1}`);
  const StringCarousel = HomepageAutoCarousel<string>;
  return renderToStaticMarkup(
    React.createElement(StringCarousel, {
      slides,
      ariaLabel: "Test carousel",
      tone: "raised" as const,
      intervalMs: 7000,
      getDotLabel: (_slide: string, index: number) => `Tampilkan item ${index + 1}`,
      renderSlide: (slide: string) => React.createElement("article", null, slide),
    }),
  );
}

function indicatorCount(html: string) {
  return (html.match(/data-home-carousel-indicator=/g) ?? []).length;
}

describe("HomepageAutoCarousel indicators", () => {
  it("renders safely with no slides and hides indicators for one slide", () => {
    expect(renderCarousel(0)).toBe("");
    expect(indicatorCount(renderCarousel(1))).toBe(0);
  });

  it("renders two and three indicators for two and three slides", () => {
    expect(indicatorCount(renderCarousel(2))).toBe(2);
    expect(indicatorCount(renderCarousel(3))).toBe(3);
  });

  it("uses a stable maximum-three window around the active slide", () => {
    expect(getVisibleIndicatorIndices(10, 0)).toEqual([0, 1, 2]);
    expect(getVisibleIndicatorIndices(10, 5)).toEqual([4, 5, 6]);
    expect(getVisibleIndicatorIndices(10, 9)).toEqual([7, 8, 9]);
    expect(getVisibleIndicatorIndices(2, 9)).toEqual([0, 1]);
    expect(indicatorCount(renderCarousel(10))).toBe(3);
  });

  it("renders Pen pagination below the slides with 44px dot buttons (CSS)", () => {
    const html = renderCarousel(3);
    expect(html).toContain('data-home-carousel-indicator="active"');
    expect(html).toContain('data-home-carousel-indicator="inactive"');
    expect(html).toContain('aria-label="Tampilkan item 1"');
    expect(html.indexOf("plp-m-pager")).toBeGreaterThan(html.indexOf("Slide 3"));
  });

  it("uses V01.3 timing: 7s events, 9s champions starting 2s later", () => {
    expect(homeSource).toContain("intervalMs={7000}");
    expect(championSource).toContain("intervalMs={9000}");
    expect(championSource).toContain("startDelayMs={2000}");
  });

  it("stops autoplay for the visit after a manual pick and skips ticks while hidden", () => {
    expect(source).toMatch(/onClick=\{\(\) => \{\s*setIsStopped\(true\);/);
    expect(source).toContain("if (document.hidden) return;");
    expect(source).toContain('event.key === "Tab" && setIsStopped(true)');
  });

  it("syncs the active dot after swipe/select and preserves reduced-motion behavior", () => {
    expect(source).toContain("setActiveIndex(api.selectedScrollSnap())");
    expect(source).toContain('api.on("select", syncSelected)');
    expect(source).toContain('window.matchMedia("(prefers-reduced-motion: reduce)")');
    expect(source).toContain("api?.scrollTo(index, prefersReducedMotion)");
  });

  it("keeps Upcoming Event and Champion Showcase on the same shared carousel shell", () => {
    expect(homeSource.match(/<HomepageAutoCarousel/g)).toHaveLength(1);
    expect(championSource.match(/<HomepageAutoCarousel/g)).toHaveLength(1);
  });
});
