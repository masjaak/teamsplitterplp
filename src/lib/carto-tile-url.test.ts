import { describe, expect, it } from "vitest";
import { cartoTileUrl } from "./carto-tile-url";

describe("cartoTileUrl", () => {
  it("keeps the legacy keyless URL when no key is configured", () => {
    expect(cartoTileUrl(undefined)).toBe(
      "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    );
    expect(cartoTileUrl("")).toBe("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png");
  });
  it("uses CARTO's documented keyed raster endpoint", () => {
    expect(cartoTileUrl("a b&c")).toBe(
      "https://basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}{r}.png?key=a%20b%26c",
    );
  });
});
