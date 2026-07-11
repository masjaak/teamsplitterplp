import { describe, expect, it } from "vitest";
import {
  adminDashboardStatsArgs,
  adminLandingHealthArgs,
  landingDistributionArgs,
} from "./phase4a-query-activation";

describe("Phase 4A query activation", () => {
  it("skips dashboard stats until auth is hydrated and the overview is active", () => {
    expect(adminDashboardStatsArgs({ adminToken: null, active: true })).toBe("skip");
    expect(adminDashboardStatsArgs({ adminToken: "token", active: false })).toBe("skip");
    expect(adminDashboardStatsArgs({ adminToken: "token", active: true })).toEqual({
      adminToken: "token",
    });
  });

  it("does not subscribe to Landing Assets health outside its route", () => {
    expect(adminLandingHealthArgs({ adminToken: "token", currentPath: "/admin" })).toBe("skip");
    expect(
      adminLandingHealthArgs({ adminToken: "token", currentPath: "/admin/landing-assets" }),
    ).toEqual({ adminToken: "token" });
  });

  it("uses the member database scan only as an explicit missing-snapshot fallback", () => {
    expect(landingDistributionArgs(undefined)).toBe("skip");
    expect(landingDistributionArgs({ totalMembers: 10 })).toBe("skip");
    expect(landingDistributionArgs(null)).toEqual({});
  });
});
