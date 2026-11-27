import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/distribution-map/DistributionMap.tsx", "utf8");
const routeSource = readFileSync("src/routes/distribution-map.tsx", "utf8");

describe("DistributionMap rendering contract", () => {
  it("keeps a measurable canvas at the map component boundary", () => {
    expect(source).toMatch(/soft-card-flat[^"]*min-h-\[480px\]/);
    expect(source).toMatch(/MapContainer[\s\S]*min-h-\[480px\]/);
    expect(routeSource).toContain("h-[clamp(440px,66vh,750px)]");
  });

  it("loads Leaflet CSS once through the map component", () => {
    expect(source).toContain('import "leaflet/dist/leaflet.css";');
  });

  it("keeps the Leaflet instance outside marker/heatmap mode branches", () => {
    expect(source.indexOf("<MapContainer")).toBeLessThan(source.indexOf('mode === "heatmap"'));
    // Basemap: OpenFreeMap vector layer inside the same Leaflet map (replaced the CARTO TileLayer).
    expect(source).toContain("<OpenFreeMapLayer");
  });
});
