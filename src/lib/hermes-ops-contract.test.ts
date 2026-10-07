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
const hermesModelSource = readFileSync("convex/hermesOpsModel.ts", "utf8");

describe("Hermes Ops UI contract", () => {
  it("keeps the dashboard card compact, reactive, and linked", () => {
    expect(cardSource).toContain("Hermes Ops");
    expect(cardSource).toContain('to="/admin/hermes"');
    expect(cardSource).toContain("anyApi.hermesOps.getOps");
    expect(dashboardWidgetsSource).toContain("<HermesOpsCard />");
    expect(dashboardPageSource).toContain("<AdminDashboardWidgets />");
  });

  it("registers the detail page in admin navigation", () => {
    expect(navSource).toContain('href: "/admin/hermes"');
    expect(hermesRouteSource).toContain('createFileRoute("/admin_/hermes")');
    expect(hermesRouteSource).toContain("Tidak tersedia");
    expect(hermesModelSource).toContain('featureKey: "tournament_write"');
  });

  it("puts feature controls before passive analytics and names the Guardian bridge", () => {
    expect(hermesRouteSource.indexOf("<FeatureControls")).toBeLessThan(
      hermesRouteSource.indexOf("<OpsOverview"),
    );
    expect(hermesRouteSource).toContain("Website System");
    expect(hermesRouteSource).toContain("Convex tetap operasional");
    expect(hermesModelSource).toContain("Pakloginpakintern");
    expect(hermesModelSource).toContain("Guardian");
  });
});
