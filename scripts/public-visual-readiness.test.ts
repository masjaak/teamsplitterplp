import { afterEach, expect, it, vi } from "vitest";
import { landingContentReady, visibleImagesReady } from "./visual-readiness.mjs";
import { readFileSync } from "node:fs";

it("measures the active V02 responsive composition at the required widths", () => {
  const source = readFileSync("scripts/check-public-visual.mjs", "utf8");
  expect(source).toContain("#home .plp-v063-hero-intro h1");
  expect(source).toContain(".plp-hall-portal-hero");
  expect(source).toContain("heroToCommunityGap");
  expect(source).toContain(".plp-photo-selectors button");
  expect(source).toContain(".plp-a-map-rail dl > div");
  expect(source).toContain('main?.querySelector("#community")');
  expect(source).toContain('element.querySelector("dt")');
  expect(source).toContain("[375, 390, 430, 768, 1440, 1920]");
  expect(source).not.toContain(".plp-team-strip");
});

afterEach(() => vi.unstubAllGlobals());

it("waits for visible images while ignoring pending images outside the screenshot", () => {
  vi.stubGlobal("window", { innerHeight: 1000, innerWidth: 1440 });
  const image = (top: number, complete: boolean, naturalWidth = 100) => ({
    complete,
    naturalWidth,
    getBoundingClientRect: () => ({
      top,
      bottom: top + 100,
      left: 0,
      right: 100,
      width: 100,
      height: 100,
    }),
  });
  vi.stubGlobal("document", { images: [image(10, true), image(2000, false)] });
  expect(visibleImagesReady()).toBe(true);
  vi.stubGlobal("document", { images: [image(10, false)] });
  expect(visibleImagesReady()).toBe(false);
  vi.stubGlobal("document", { images: [image(10, true, 0)] });
  expect(visibleImagesReady()).toBe(false);
});

it("waits for stable V02 sections without requiring removed team statistics", () => {
  const required = new Set([
    "#home .plp-v063-hero-intro h1",
    "#community",
    "#map",
    ".plp-champions-section",
    "#merch",
    "#join",
    ".plp-public-footer",
  ]);
  let rootReady = false;
  vi.stubGlobal("document", {
    querySelector: (selector: string) =>
      selector === '.plp-home[data-landing-v3-structure="true"]' && rootReady
        ? { querySelector: (child: string) => (required.has(child) ? {} : null) }
        : null,
  });
  expect(landingContentReady()).toBe(false);
  rootReady = true;
  expect(landingContentReady()).toBe(true);
  required.delete("#map");
  expect(landingContentReady()).toBe(false);
});
