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

  it("styles the active item as a light pill and inactive items as compact dots", () => {
    const html = renderCarousel(3);
    expect(html).toContain('data-home-carousel-indicator="active"');
    expect(html).toContain('data-home-carousel-indicator="inactive"');
    expect(html).toContain("w-6");
    expect(html).toContain("w-1.5");
    expect(html).toContain("bg-white/95");
    expect(html).toContain("bg-white/55");
  });

  it("places the indicator wrapper inside Carousel without the old external margin", () => {
    const carouselStart = source.indexOf("<Carousel");
    const selectorStart = source.indexOf("data-home-carousel-placement={");
    const carouselEnd = source.indexOf("</Carousel>", carouselStart);
    expect(carouselStart).toBeGreaterThan(-1);
    expect(selectorStart).toBeGreaterThan(carouselStart);
    expect(selectorStart).toBeLessThan(carouselEnd);
    expect(source).not.toContain("mt-2.5 flex items-center justify-center");
  });

  it("keeps indicators interactive and autoplay timing unchanged", () => {
    const html = renderCarousel(2);
    expect(html).toContain('aria-label="Buka slide 1: Tampilkan item 1"');
    expect(source).toContain("onClick={() => api?.scrollTo(index)}");
    expect(source).toContain("}, 5000);");
  });

  it("supports member-home event dots inside the poster without changing the default carousel", () => {
    expect(source).toContain('indicatorVariant?: "default" | "memberHomeEvent"');
    expect(source).toContain("data-home-carousel-variant={indicatorVariant}");
    expect(source).toContain("bottom-[60px]");
    expect(source).toContain("h-11 w-11");
    expect(source).toContain("rounded-full bg-[var(--action)]");
    expect(source).toContain("rounded-full bg-white/70");
    expect(homeSource).toContain('indicatorVariant="memberHomeEvent"');
  });

  it("syncs the active dot after swipe/select and preserves reduced-motion behavior", () => {
    expect(source).toContain("setActiveIndex(api.selectedScrollSnap())");
    expect(source).toContain('api.on("select", syncSelected)');
    expect(source).toContain('window.matchMedia("(prefers-reduced-motion: reduce)")');
    expect(source).toContain("prefersReducedMotion");
  });

  it("keeps Upcoming Event and Champion Showcase on the same shared carousel shell", () => {
    expect(homeSource.match(/<HomepageAutoCarousel/g)).toHaveLength(1);
    expect(championSource.match(/<HomepageAutoCarousel/g)).toHaveLength(1);
    expect(homeSource.match(/indicatorVariant="memberHomeEvent"/g)).toHaveLength(1);
  });
});
