import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./AdminDashboardWidgets.tsx", import.meta.url), "utf8");
const adminRouteSource = readFileSync(new URL("../../routes/admin.tsx", import.meta.url), "utf8");

describe("AdminDashboardWidgets labels", () => {
  it("labels testimonial pending queue as landing review pending", () => {
    expect(source).toContain('label="Landing Review Pending"');
    expect(source).toContain("Review testimonial yang menunggu approval landing.");
    expect(source).not.toContain('label="Pending Approval"');
  });

  it("isolates an optional dashboard query failure from the rest of the admin route", () => {
    expect(adminRouteSource).toContain('<RouteErrorBoundary label="Ringkasan admin">');
    expect(adminRouteSource).toContain("<AdminDashboardWidgets />");
    expect(adminRouteSource).toContain("</RouteErrorBoundary>");
    expect(adminRouteSource.indexOf("<AdminDashboardWidgets />")).toBeGreaterThan(
      adminRouteSource.indexOf('<RouteErrorBoundary label="Ringkasan admin">'),
    );
    expect(adminRouteSource.indexOf("</RouteErrorBoundary>")).toBeGreaterThan(
      adminRouteSource.indexOf("<AdminDashboardWidgets />"),
    );
    expect(adminRouteSource).not.toContain("<AdminAnnouncementsSection />");
  });
});
