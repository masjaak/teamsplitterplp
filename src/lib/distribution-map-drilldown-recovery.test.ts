import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const drawerSource = readFileSync(
  "src/components/distribution-map/RegionDrawer.tsx",
  "utf8",
);
const mapRouteSource = readFileSync(
  "src/routes/distribution-map.tsx",
  "utf8",
);
const backendSource = readFileSync(
  "convex/distributionSnapshots.ts",
  "utf8",
);

describe("PLP Community Analytics Member-Level Distribution Drilldown Recovery", () => {
  describe("Defect A & D — Error Isolation and Safe Query Lifecycle", () => {
    it("protects RegionDrawer and ProvinceDetailPanel with RouteErrorBoundary in distribution-map route", () => {
      expect(mapRouteSource).toContain("RouteErrorBoundary");
      expect(mapRouteSource).toMatch(/<RouteErrorBoundary[^>]*>\s*<RegionDrawer/);
      expect(mapRouteSource).toMatch(/<RouteErrorBoundary[^>]*>\s*<ProvinceDetailPanel/);
    });

    it("skips getCityMembers query safely when city or city.city is missing or empty", () => {
      expect(drawerSource).toContain("cityKey ?");
      expect(drawerSource).toContain('"skip"');
      expect(drawerSource).not.toContain("useQuery(anyApi.distributionSnapshots.getCityMembers, { cityKey: city.city })");
    });
  });

  describe("Defect B — Dataset Revision Binding & Non-Drift Invariant", () => {
    it("derives aggregateCount from snapshot dataset data without live census overwrite drift", () => {
      // Backend must preserve snapshot dataset aggregateCount and calculate unresolved count
      expect(backendSource).toContain("const unresolvedMemberCount = Math.max(0, aggregateCount - visibleMemberCount)");
      expect(backendSource).not.toContain("aggregateCount = city.count;");
    });

    it("enforces aggregateCount = visibleMemberCount + unresolvedMemberCount invariant across consistency statuses", () => {
      expect(backendSource).toContain('consistencyStatus: aggregateCount > 0 ? "legacy_unavailable" : "zero_members"');
      expect(backendSource).toContain("consistencyStatus =");
      expect(backendSource).toContain('"complete"');
      expect(backendSource).toContain('"partial_identity"');
    });
  });

  describe("Defect C — Privacy & Authorization", () => {
    it("ensures public snapshot payload remains aggregate-only", () => {
      const dataStripSource = readFileSync("convex/dataStrip.ts", "utf8");
      expect(dataStripSource).not.toMatch(/members:\s*members/);
    });
  });
});
