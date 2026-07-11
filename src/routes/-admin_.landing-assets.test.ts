import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("./admin_.landing-assets.tsx", import.meta.url),
  "utf8",
);

describe("admin/landing-assets route", () => {
  it("imports LandingAssetsBoundary to isolate crashes from the admin shell", () => {
    expect(source).toContain("LandingAssetsBoundary");
  });

  it("wraps LandingContentAdminSection in LandingAssetsBoundary inside AdminShell", () => {
    expect(source).toContain("<LandingAssetsBoundary>");
    expect(source).toContain("</LandingAssetsBoundary>");
  });
});
