import { afterEach, expect, it, vi } from "vitest";
import { landingContentReady, visibleImagesReady } from "./visual-readiness.mjs";

afterEach(() => vi.unstubAllGlobals());

it("waits for visible images while ignoring pending images outside the screenshot", () => {
  vi.stubGlobal("window", { innerHeight: 1000, innerWidth: 1440 });
  const image = (top: number, complete: boolean, naturalWidth = 100) => ({
    complete, naturalWidth,
    getBoundingClientRect: () => ({ top, bottom: top + 100, left: 0, right: 100, width: 100, height: 100 }),
  });
  vi.stubGlobal("document", { images: [image(10, true), image(2000, false)] });
  expect(visibleImagesReady()).toBe(true);
  vi.stubGlobal("document", { images: [image(10, false)] });
  expect(visibleImagesReady()).toBe(false);
  vi.stubGlobal("document", { images: [image(10, true, 0)] });
  expect(visibleImagesReady()).toBe(false);
});

it("waits for populated landing statistics and the canonical team images", () => {
  let stats = ["—", "—", "—", "—"];
  let logos = [{ complete: true, naturalWidth: 100 }, { complete: false, naturalWidth: 0 }];
  vi.stubGlobal("document", { querySelectorAll: (selector: string) =>
    selector === ".plp-hero-bottom strong"
      ? stats.map(textContent => ({ textContent }))
      : logos,
  });
  expect(landingContentReady()).toBe(false);
  stats = ["886", "93", "2", "6"];
  expect(landingContentReady()).toBe(false);
  logos = logos.map(() => ({ complete: true, naturalWidth: 100 }));
  expect(landingContentReady()).toBe(true);
  stats = ["0", "0", "0", "0"];
  expect(landingContentReady()).toBe(true);
  logos = [];
  expect(landingContentReady()).toBe(false);
});
