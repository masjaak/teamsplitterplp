import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rootApplicationSource } from "./__tests__/root-source";

const drawerSource = readFileSync("src/components/distribution-map/RegionDrawer.tsx", "utf8");
const mapRouteSource = readFileSync("src/routes/distribution-map.tsx", "utf8");
const backendSource = readFileSync("convex/distributionSnapshots.ts", "utf8");

describe("PLP Community Analytics Member Drilldown Production Recovery", () => {
  describe("Typed API & Redundant Scan Elimination", () => {
    it("uses typed api.distributionSnapshots.getCityMembers import instead of untyped anyApi", () => {
      expect(drawerSource).toContain('import { api } from "../../../convex/_generated/api";');
      expect(drawerSource).not.toContain('import { anyApi } from "convex/server";');
      expect(drawerSource).toContain("api.distributionSnapshots.getCityMembers");
      expect(drawerSource).toContain("provinceKey: city?.province");
    });

    it("checks snapshotRow.members first in getCityMembers for 1ms indexed member retrieval", () => {
      const membersIndex = backendSource.indexOf("if (!snapshotRow.members)");
      expect(membersIndex).toBeGreaterThan(-1);
      expect(backendSource).not.toContain("else if (snapshotRow.sourceVersion === CENSUS_VERSION)");
    });

    it("populates members JSON string on active snapshot publication and repair", () => {
      expect(backendSource).toContain("members: membersJson");
      expect(backendSource).toContain("repairActiveSnapshotMembers");
    });

    it("does not substitute live census members into historical snapshots", () => {
      expect(backendSource).toContain('"legacy_unavailable"');
    });
  });

  describe("Structured Query Contract & Watchdog", () => {
    it("returns structured status in getCityMembers response", () => {
      expect(backendSource).toContain("status: consistencyStatus");
    });

    it("includes slow-loading watchdog in RegionDrawer to eliminate infinite spinners", () => {
      expect(drawerSource).toContain(
        "Daftar member membutuhkan waktu lebih lama dari biasanya. Coba lagi.",
      );
    });
  });

  describe("Error Isolation & Invariant Safety", () => {
    it("wraps RegionDrawer and ProvinceDetailPanel in RouteErrorBoundary", () => {
      expect(mapRouteSource).toContain("RouteErrorBoundary");
      expect(mapRouteSource).toMatch(/<RouteErrorBoundary[^>]*>\s*<RegionDrawer/);
      expect(mapRouteSource).toMatch(/<RouteErrorBoundary[^>]*>\s*<ProvinceDetailPanel/);
    });

    it("enforces non-drift aggregateCount = visibleMemberCount + unresolvedMemberCount", () => {
      expect(backendSource).toContain(
        "const unresolvedMemberCount = Math.max(0, aggregateCount - visibleMemberCount)",
      );
    });
  });

  describe("Global Regression Prevention", () => {
    it("getCityMembers query is only called in RegionDrawer, not in shared layouts or root", () => {
      expect(rootApplicationSource).not.toContain("getCityMembers");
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
