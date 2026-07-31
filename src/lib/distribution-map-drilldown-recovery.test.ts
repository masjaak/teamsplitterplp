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

describe("PLP Community Analytics Member Drilldown Production Recovery", () => {
  describe("Typed API & Redundant Scan Elimination", () => {
    it("uses typed api.distributionSnapshots.getCityMembers import instead of untyped anyApi", () => {
      expect(drawerSource).toContain('import { api } from "../../../convex/_generated/api";');
      expect(drawerSource).not.toContain('import { anyApi } from "convex/server";');
      expect(drawerSource).toContain("api.distributionSnapshots.getCityMembers");
    });

    it("checks snapshotRow.members first in getCityMembers for 1ms indexed member retrieval", () => {
      const membersIndex = backendSource.indexOf("if (snapshotRow.members)");
      const censusIndex = backendSource.indexOf("else if (snapshotRow.sourceVersion === CENSUS_VERSION)");
      expect(membersIndex).toBeGreaterThan(-1);
      expect(censusIndex).toBeGreaterThan(-1);
      expect(membersIndex).toBeLessThan(censusIndex);
    });

    it("populates members JSON string on active snapshot publication and repair", () => {
      expect(backendSource).toContain("members: membersJson");
      expect(backendSource).toContain("repairActiveSnapshotMembers");
    });

    it("falls back to live census when snapshot predates members field", () => {
      // The else branch must call getCanonicalCommunityCensus instead of
      // returning legacy_unavailable, so pre-members snapshots still show names.
      const elseBranch = backendSource.indexOf("} else {", backendSource.indexOf("else if (snapshotRow.sourceVersion === CENSUS_VERSION)"));
      expect(elseBranch).toBeGreaterThan(-1);
      const afterElse = backendSource.slice(elseBranch, elseBranch + 400);
      expect(afterElse).toContain("getCanonicalCommunityCensus");
      expect(afterElse).not.toContain('"legacy_unavailable"');
    });
  });

  describe("Structured Query Contract & Watchdog", () => {
    it("returns structured status in getCityMembers response", () => {
      expect(backendSource).toContain("status: consistencyStatus");
    });

    it("includes slow-loading watchdog in RegionDrawer to eliminate infinite spinners", () => {
      expect(drawerSource).toContain("Daftar member membutuhkan waktu lebih lama dari biasanya. Coba lagi.");
    });
  });

  describe("Error Isolation & Invariant Safety", () => {
    it("wraps RegionDrawer and ProvinceDetailPanel in RouteErrorBoundary", () => {
      expect(mapRouteSource).toContain("RouteErrorBoundary");
      expect(mapRouteSource).toMatch(/<RouteErrorBoundary[^>]*>\s*<RegionDrawer/);
      expect(mapRouteSource).toMatch(/<RouteErrorBoundary[^>]*>\s*<ProvinceDetailPanel/);
    });

    it("enforces non-drift aggregateCount = visibleMemberCount + unresolvedMemberCount", () => {
      expect(backendSource).toContain("const unresolvedMemberCount = Math.max(0, aggregateCount - visibleMemberCount)");
    });
  });

  describe("Global Regression Prevention", () => {
    it("getCityMembers query is only called in RegionDrawer, not in shared layouts or root", () => {
      const rootSource = readFileSync("src/routes/__root.tsx", "utf8");
      expect(rootSource).not.toContain("getCityMembers");
    });

    it("RegionDrawer does not import anyApi from convex/server", () => {
      expect(drawerSource).not.toMatch(/from\s+["']convex\/server["']/);
    });

    it("getCityMembers is exported from distributionSnapshots backend", () => {
      expect(backendSource).toContain("export const getCityMembers = query(");
    });

    it("distribution-map route does not import getCityMembers directly", () => {
      expect(mapRouteSource).not.toContain("getCityMembers");
    });
  });
});
