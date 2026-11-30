import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const cardSource = readFileSync("src/components/admin/HermesOpsCard.tsx", "utf8");
const dashboardWidgetsSource = readFileSync(
  "src/features/admin/shared/overview/AdminDashboardWidgets.tsx",
  "utf8",
);
const dashboardPageSource = readFileSync("src/features/admin/dashboard/DashboardPage.tsx", "utf8");
const navSource = readFileSync("src/lib/admin-nav.ts", "utf8");
const hermesRouteSource = readFileSync("src/routes/admin_.hermes.tsx", "utf8");
const hermesPageSource = readFileSync("src/features/admin/hermes/HermesOpsPage.tsx", "utf8");
const hermesMetricsSource = readFileSync(
  "src/features/admin/hermes/components/HermesOpsMetrics.tsx",
  "utf8",
);
const hermesControlsSource = readFileSync(
  "src/features/admin/hermes/components/HermesOpsControls.tsx",
  "utf8",
);
const hermesModelSource = readFileSync("convex/hermesOpsModel.ts", "utf8");

describe("Hermes Ops UI contract", () => {
  it("keeps the dashboard card compact, reactive, and linked", () => {
    expect(cardSource).toContain("Hermes Ops");
    expect(cardSource).toContain('to="/admin/hermes"');
    expect(cardSource).toContain("anyApi.hermesOps.getOps");
    expect(cardSource).toContain("summaryOnly: true");
    expect(dashboardWidgetsSource).toContain("<HermesOpsCard />");
    expect(dashboardPageSource).toContain("<AdminDashboardWidgets />");
  });

  it("registers the detail page in admin navigation", () => {
    expect(navSource).toContain('href: "/admin/hermes"');
    expect(hermesRouteSource).toContain('createFileRoute("/admin_/hermes")');
    expect(hermesRouteSource).toContain("<HermesOpsContent />");
    expect(hermesRouteSource).not.toContain("anyApi.hermesOps");
    expect(hermesControlsSource).toContain("Tidak tersedia");
    expect(hermesModelSource).toContain('featureKey: "tournament_write"');
  });

  it("puts feature controls before passive analytics and names the Guardian bridge", () => {
    expect(hermesPageSource.indexOf("<FeatureControls")).toBeLessThan(
      hermesPageSource.indexOf("<OpsOverview"),
    );
    expect(hermesMetricsSource).toContain("Website System");
    expect(hermesMetricsSource).toContain("Convex tetap operasional");
    expect(hermesModelSource).toContain("Pakloginpakintern");
    expect(hermesModelSource).toContain("Guardian");
  });
});
