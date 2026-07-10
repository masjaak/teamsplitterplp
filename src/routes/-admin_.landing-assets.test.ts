import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("./admin_.landing-assets.tsx", import.meta.url),
  "utf8",
);

describe("admin/landing-assets route", () => {
  it("imports RouteErrorBoundary to isolate crashes from the admin shell", () => {
    expect(source).toContain("RouteErrorBoundary");
  });

  it("wraps LandingContentAdminSection in RouteErrorBoundary inside AdminShell", () => {
    expect(source).toContain("<RouteErrorBoundary>");
    expect(source).toContain("</RouteErrorBoundary>");
  });
});
