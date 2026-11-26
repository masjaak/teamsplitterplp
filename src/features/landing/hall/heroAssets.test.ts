import { afterEach, expect, it, vi } from "vitest";
import { createHeroAssets } from "../../../../public/assets/plp-hall/runtime/hero-assets.mjs";

afterEach(() => vi.unstubAllGlobals());

it.each([
  [undefined, "mobile"],
  [{ downlink: 2, effectiveType: "4g" }, "mobile"],
  [{ downlink: 20, effectiveType: "4g" }, "desktop"],
])("prefetches a complete V3 scene using measured bandwidth: %j", (connection, variant) => {
  vi.stubGlobal("innerWidth", 1440);
  vi.stubGlobal("navigator", { connection, deviceMemory: 8 });
  const fetcher = vi.fn().mockResolvedValue(new Response());
  vi.stubGlobal("fetch", fetcher);
  const signal = new AbortController().signal;
  const assets = createHeroAssets(signal);
  expect(assets.variant).toBe(variant);
  expect(assets.modelFiles).toEqual([
    `hall-new-v3-${variant}.glb`,
    "trophy-polished-v2.glb",
    "flag-polished-v2.glb",
  ]);
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(fetcher.mock.calls.every(([, options]) => options.signal === signal)).toBe(true);
});
