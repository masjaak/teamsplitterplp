import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const cardSource = readFileSync("src/components/admin/HermesOpsCard.tsx", "utf8");
const dashboardWidgetsSource = readFileSync(
  "src/components/admin/AdminDashboardWidgets.tsx",
  "utf8",
);
const adminRouteSource = readFileSync("src/routes/admin.tsx", "utf8");
const navSource = readFileSync("src/lib/admin-nav.ts", "utf8");
const hermesRouteSource = readFileSync("src/routes/admin_.hermes.tsx", "utf8");
const hermesModelSource = readFileSync("convex/hermesOpsModel.ts", "utf8");

describe("Hermes Ops UI contract", () => {
  it("keeps the dashboard card compact, reactive, and linked", () => {
    expect(cardSource).toContain("Hermes Ops");
    expect(cardSource).toContain('to="/admin/hermes"');
    expect(cardSource).toContain("anyApi.hermesOps.getOps");
    expect(dashboardWidgetsSource).toContain("<HermesOpsCard />");
    expect(adminRouteSource).toContain("<AdminDashboardWidgets />");
  });

  it("registers the detail page in admin navigation", () => {
    expect(navSource).toContain('href: "/admin/hermes"');
    expect(hermesRouteSource).toContain('createFileRoute("/admin_/hermes")');
    expect(hermesRouteSource).toContain("Belum terhubung");
    expect(hermesModelSource).toContain('featureKey: "tournament_write"');
  });
});
