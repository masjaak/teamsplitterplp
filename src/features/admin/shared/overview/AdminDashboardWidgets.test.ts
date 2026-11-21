import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./AdminDashboardWidgets.tsx", import.meta.url), "utf8");
const dashboardPageSource = readFileSync(
  new URL("../../dashboard/DashboardPage.tsx", import.meta.url),
  "utf8",
);

describe("AdminDashboardWidgets labels", () => {
  it("labels testimonial pending queue as landing review pending", () => {
    expect(source).toContain('label="Landing Review Pending"');
    expect(source).toContain("Review testimonial yang menunggu approval landing.");
    expect(source).not.toContain('label="Pending Approval"');
  });

  it("isolates an optional dashboard query failure from the rest of the admin route", () => {
    const labelIdx = dashboardPageSource.indexOf('<RouteErrorBoundary label="Ringkasan admin">');
    const widgetIdx = dashboardPageSource.indexOf("<AdminDashboardWidgets />");
    const closeIdx = dashboardPageSource.indexOf("</RouteErrorBoundary>", labelIdx + 1);
    expect(labelIdx).toBeGreaterThan(0);
    expect(widgetIdx).toBeGreaterThan(labelIdx);
    expect(closeIdx).toBeGreaterThan(widgetIdx);
    expect(dashboardPageSource).not.toContain("<AdminAnnouncementsSection />");
  });

  it("uses the staging Supabase analytics reader and refresh signal when opted in", () => {
    expect(source).toContain("getSupabaseDevAdminAnalyticsStats");
    expect(source).toContain("subscribeToSupabaseDevAdminAnalyticsSignal");
    expect(source).toContain("isSupabaseDevAnalyticsEnabled");
    expect(source).toContain("anyApi.communityStats.getAdminAnalyticsStats");
  });
});
