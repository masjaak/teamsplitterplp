import { afterEach, expect, it, vi } from "vitest";
import {
  landingContentReady,
  reducedMotionHallReady,
  visibleImagesReady,
} from "./visual-readiness.mjs";

afterEach(() => vi.unstubAllGlobals());

it("waits for decoded visible images while ignoring pending images outside the screenshot", async () => {
  vi.stubGlobal("window", { innerHeight: 1000, innerWidth: 1440 });
  const image = (
    top: number,
    complete: boolean,
    naturalWidth = 100,
    decode = vi.fn().mockResolvedValue(undefined),
  ) => ({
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
    decode,
  });
  vi.stubGlobal("document", { images: [image(10, true), image(2000, false)] });
  await expect(visibleImagesReady()).resolves.toBe(true);
  vi.stubGlobal("document", { images: [image(10, false)] });
  await expect(visibleImagesReady()).resolves.toBe(false);
  vi.stubGlobal("document", { images: [image(10, true, 0)] });
  await expect(visibleImagesReady()).resolves.toBe(false);
  vi.stubGlobal("document", {
    images: [image(10, true, 100, vi.fn().mockRejectedValue(new Error("decode failed")))],
  });
  await expect(visibleImagesReady()).resolves.toBe(false);
});

const requiredSections = [
  "#home #hero-title",
  "#community",
  "#mabar",
  "#gallery",
  "#map",
  ".plp-champions-section",
  "#merch",
  "#reviews",
  "#join",
  ".plp-public-footer",
];

it("waits for the V02 landing section structure", () => {
  let galleryMissing = true;
  const checked: string[] = [];
  const main = {
    querySelector: (selector: string) => {
      checked.push(selector);
      return selector === "#gallery" && galleryMissing ? null : {};
    },
  };
  vi.stubGlobal("document", {
    querySelector: (selector: string) =>
      selector === 'main[data-landing-v3-structure="true"]' ? main : null,
  });
  expect(landingContentReady()).toBe(false);
  galleryMissing = false;
  checked.length = 0;
  expect(landingContentReady()).toBe(true);
  expect(checked).toEqual(requiredSections);
});

it("waits for the reduced-motion Hall poster source", () => {
  const poster = {
    currentSrc: "https://example.test/hall-intro.webp",
    complete: true,
    naturalWidth: 100,
  };
  const hero = {
    dataset: { sceneState: "poster" },
    querySelector: () => poster,
  };
  vi.stubGlobal("document", { querySelector: () => hero });
  expect(reducedMotionHallReady()).toBe(false);
  hero.dataset.sceneState = "reduced";
  expect(reducedMotionHallReady()).toBe(false);
  poster.currentSrc = "https://example.test/hall-static.webp";
  expect(reducedMotionHallReady()).toBe(true);
});
