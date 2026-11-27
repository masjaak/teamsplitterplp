import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  isFatalBasemapError,
  OPENFREEMAP_ATTRIBUTION,
  OPENFREEMAP_POSITRON_STYLE,
} from "./openfreemap";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("OpenFreeMap basemap", () => {
  it("uses the keyless OpenFreeMap Positron style", () => {
    expect(OPENFREEMAP_POSITRON_STYLE).toBe("https://tiles.openfreemap.org/styles/positron");
  });

  it("credits OpenFreeMap, OpenMapTiles and OpenStreetMap", () => {
    expect(OPENFREEMAP_ATTRIBUTION).toMatch(/OpenFreeMap[\s\S]*OpenMapTiles[\s\S]*OpenStreetMap/);
    expect(OPENFREEMAP_ATTRIBUTION).toContain("https://www.openstreetmap.org/copyright");
  });

  it("treats only style-level errors as fatal; tile errors are retried", () => {
    expect(isFatalBasemapError({})).toBe(true);
    expect(isFatalBasemapError({ sourceId: "openmaptiles" })).toBe(false);
    expect(isFatalBasemapError({ sourceId: "openmaptiles", tile: {} })).toBe(false);
  });

  it("removed every CARTO runtime reference and key", () => {
    const map = read("../components/distribution-map/DistributionMap.tsx");
    const layer = read("../components/distribution-map/OpenFreeMapLayer.tsx");
    expect(map + layer).not.toMatch(/cartocdn|CARTO_BASEMAPS/i);
    expect(read("../../.env.example")).not.toMatch(/CARTO/);
  });

  it("is allowed by the production CSP and keeps the old tile host out", () => {
    const vercel = read("../../vercel.json");
    expect(vercel).toContain("https://tiles.openfreemap.org");
    expect(vercel).not.toContain("cartocdn");
  });
});
