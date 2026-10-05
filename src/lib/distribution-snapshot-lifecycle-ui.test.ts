import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const adminSource = existsSync("src/features/admin/analytics/CommunityAnalytics.tsx")
  ? readFileSync("src/features/admin/analytics/CommunityAnalytics.tsx", "utf8")
  : "";
const analyticsPage = existsSync("src/features/admin/analytics/AnalyticsAdminPage.tsx")
  ? readFileSync("src/features/admin/analytics/AnalyticsAdminPage.tsx", "utf8")
  : "";
const distributionRoute = readFileSync("src/routes/admin_.distribution.tsx", "utf8");
const analyticsRoute = readFileSync("src/routes/admin_.analytics.tsx", "utf8");
const publicSource = readFileSync("src/routes/distribution-map.tsx", "utf8");
const freshnessCard = readFileSync(
  "src/components/distribution-map/DatasetInfoCard.tsx",
  "utf8",
);

describe("distribution snapshot lifecycle UI", () => {
  it("keeps canonical and legacy analytics URLs on one feature page", () => {
    expect(distributionRoute).toContain("AnalyticsAdminPage");
    expect(analyticsRoute).toContain("AnalyticsAdminPage");
    expect(analyticsPage).toContain('currentPath="/admin/analytics"');
    expect(analyticsPage).toContain("<CommunityAnalytics />");
  });

  it("keeps both route shells thin and analytics feature modules under 500 lines", () => {
    for (const route of [distributionRoute, analyticsRoute]) {
      expect(route.split("\n").length).toBeLessThanOrEqual(250);
    }
    for (const module of [analyticsPage, adminSource]) {
      expect(module.split("\n").length).toBeLessThanOrEqual(500);
    }
  });

  it("generates a canonical draft and publishes it with separate admin actions", () => {
    expect(adminSource).toContain("generateSnapshot(");
    expect(adminSource).toContain("publishGeneratedSnapshot(");
    expect(adminSource).not.toContain("parseExcelFile");
    expect(adminSource).not.toContain("publishSnapshot(");
    expect(adminSource).not.toContain("deleteSnapshot(");
    expect(adminSource).not.toContain("activateSnapshot(");
  });

  it("only offers publish for canonical drafts and labels legacy rows honestly", () => {
    expect(adminSource).toContain("s.status === \"draft\" && isCanonical");
    expect(adminSource).toContain("!isCanonical &&");
    expect(adminSource).toContain("Legacy draft — tidak bisa dipublish via flow baru.");
    expect(adminSource).toContain("members (legacy source)");
  });

  it("shows the live projection timestamp on the public map", () => {
    expect(publicSource).toContain("generatedAt={live.generatedAt}");
    expect(publicSource).toContain("live\n");
    expect(freshnessCard).toContain("Data diperbarui pada");
    expect(freshnessCard).toContain('timeZone: "Asia/Jakarta"');
  });

  it("handles complete, partial, legacy unavailable, and zero member states in RegionDrawer", () => {
    const drawerSource = readFileSync(
      "src/components/distribution-map/RegionDrawer.tsx",
      "utf8",
    );
    expect(drawerSource).toContain("distributionSnapshots.getCityMembers");
    expect(drawerSource).toContain("displayMembers.length > 0");
    expect(drawerSource).toContain("Daftar member tidak tersedia untuk snapshot lama ini.");
    expect(drawerSource).toContain("Belum ada member terpetakan di kota ini.");
    expect(drawerSource).toContain("member belum memiliki identitas tampilan yang valid.");
  });
});
