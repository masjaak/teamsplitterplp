import { describe, expect, it } from "vitest";
import { CRITICAL_ROUTES, evaluateRouteHealth, redactDiagnostic } from "./route-smoke-lib.mjs";

describe("browser route smoke health rules", () => {
  it("covers the signed-out Clerk routes", () => {
    expect(CRITICAL_ROUTES).toContain("/sign-in");
    expect(CRITICAL_ROUTES).toContain("/sign-up");
  });

  it("rejects generic fatal error copy and reports its route", () => {
    expect(
      evaluateRouteHealth({
        route: "/profile",
        text: "Halaman ini lagi ada kendala",
        hydrated: true,
        events: [],
        navigationCount: 1,
      }),
    ).toEqual(['/profile: rendered fatal copy: "Halaman ini lagi ada kendala"']);
  });

  it("rejects uncaught console errors", () => {
    expect(
      evaluateRouteHealth({
        route: "/home",
        text: "Home",
        hydrated: true,
        events: ["console.error: query exploded"],
        navigationCount: 1,
      }),
    ).toEqual(["/home: console.error: query exploded"]);
  });

  it("accepts legitimate empty states", () => {
    expect(
      evaluateRouteHealth({
        route: "/history",
        text: "Belum ada riwayat pertandingan.",
        hydrated: true,
        events: [],
        navigationCount: 1,
      }),
    ).toEqual([]);
  });

  it("redacts credentials from diagnostics", () => {
    expect(redactDiagnostic("authorization: Bearer secret-value token=abc123")).not.toContain(
      "secret-value",
    );
    expect(redactDiagnostic("authorization: Bearer secret-value token=abc123")).not.toContain(
      "abc123",
    );
  });
});
