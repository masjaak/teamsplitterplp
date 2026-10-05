import { afterEach, expect, it, vi } from "vitest";
import { visibleImagesReady } from "./visual-readiness.mjs";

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
